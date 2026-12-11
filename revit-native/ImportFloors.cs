using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using Forms = System.Windows.Forms;

namespace MEMO.Revit;

[Transaction(TransactionMode.Manual)]
public class ImportFloors : IExternalCommand
{
    const string Prefix = "MEMO:Superblock:floor:";
    const double Tol = 0.001;
    static string Str(JsonElement e, string key) => e.GetProperty(key).GetString() ?? throw new InvalidDataException(key);
    static double Num(JsonElement e, string key) => e.GetProperty(key).GetDouble();
    static bool HasGeometry(JsonElement e, string key) => e.TryGetProperty(key,out var a) && a.ValueKind != JsonValueKind.Null && (a.ValueKind != JsonValueKind.Array || a.GetArrayLength()>0);
    static string? Mark(Element e) => e.get_Parameter(BuiltInParameter.ALL_MODEL_INSTANCE_COMMENTS)?.AsString();
    static XYZ Point(JsonElement p) => new XYZ(p[0].GetDouble(),-p[1].GetDouble(),0);
    static CurveLoop Loop(JsonElement ring, bool outer, double shortTol)
    {
        var p=ring.EnumerateArray().Select(Point).ToList();
        if(p.Count>1 && p[0].DistanceTo(p[^1])<1e-8) p.RemoveAt(p.Count-1);
        if(p.Count<3) throw new InvalidDataException("Fewer than three vertices");
        if(p.Any(v=>!double.IsFinite(v.X)||!double.IsFinite(v.Y))) throw new InvalidDataException("Nonfinite coordinates");
        double area=0;
        for(int i=0;i<p.Count;i++){var a=p[i];var b=p[(i+1)%p.Count];area+=a.X*b.Y-b.X*a.Y;}
        if(Math.Abs(area)<1e-7) throw new InvalidDataException("Zero area");
        if((area>0)!=outer) p.Reverse();
        var loop=new CurveLoop();
        for(int i=0;i<p.Count;i++){
            XYZ a=p[i], b=p[(i+1)%p.Count];
            if(a.DistanceTo(b)<=shortTol) throw new InvalidDataException("Edge shorter than Revit tolerance; not simplified");
            loop.Append(Line.CreateBound(a,b));
        }
        return loop;
    }
    static Level LevelAt(Document doc, double z, int raw)
    {
        var existing=new FilteredElementCollector(doc).OfClass(typeof(Level)).Cast<Level>().FirstOrDefault(l=>Math.Abs(l.ProjectElevation-z)<Tol);
        if(existing!=null) return existing;
        var l=Level.Create(doc,z);
        l.Name="MEMO "+(raw<0?"Basement "+(-raw):"Level "+(raw+1))+" ("+z.ToString("0.###",CultureInfo.InvariantCulture)+" ft)";
        return l;
    }
    static FloorType TypeAt(Document doc, FloorType seed, double h)
    {
        var name="MEMO Slab "+h.ToString("0.#########",CultureInfo.InvariantCulture)+" ft";
        var found=new FilteredElementCollector(doc).OfClass(typeof(FloorType)).Cast<FloorType>().FirstOrDefault(t=>t.Name==name);
        if(found!=null){
            if(Math.Abs((found.GetCompoundStructure()?.GetWidth()??-1)-h)>Tol) throw new InvalidDataException("Existing MEMO type thickness mismatch");
            return found;
        }
        var type=(FloorType)seed.Duplicate(name);
        var layer=new CompoundStructureLayer(h,MaterialFunctionAssignment.Structure,ElementId.InvalidElementId);
        type.SetCompoundStructure(CompoundStructure.CreateSimpleCompoundStructure(new List<CompoundStructureLayer>{layer}));
        return type;
    }
    public Result Execute(ExternalCommandData data, ref string message, ElementSet elements)
    {
        var doc=data.Application.ActiveUIDocument?.Document;
        if(doc==null || doc.IsFamilyDocument || doc.IsReadOnly){message="Open an editable architectural project first.";return Result.Failed;}
        using var picker=new Forms.OpenFileDialog{Filter="Superblock JSON (*.json)|*.json",Title="Select Native Revit floor package or geometry JSON"};
        if(picker.ShowDialog()!=Forms.DialogResult.OK)return Result.Cancelled;
        try{
            using var json=JsonDocument.Parse(File.ReadAllText(picker.FileName));
            var root=json.RootElement;
            if(Str(root,"units")!="feet") throw new InvalidDataException("Expected feet");
            var floorHeight=Num(root.GetProperty("section"),"floorHeight");
            if(!double.IsFinite(floorHeight)||floorHeight<=0)throw new InvalidDataException("Invalid storey height");
            var slabs=root.GetProperty("elements").EnumerateArray().Where(e=>Str(e,"type")=="IFCSLAB").ToList();
            if(slabs.Count==0)throw new InvalidDataException("No IFC slab definitions");
            var seed=new FilteredElementCollector(doc).OfClass(typeof(FloorType)).Cast<FloorType>().FirstOrDefault(t=>!t.IsFoundationSlab && t.GetCompoundStructure()!=null)??throw new InvalidOperationException("No architectural floor type in template");
            var seen=new HashSet<string>(new FilteredElementCollector(doc).OfClass(typeof(Floor)).Cast<Floor>().Select(Mark).Where(s=>s!=null).Select(s=>s!),StringComparer.Ordinal);
            var report=new List<string>{"Source: "+picker.FileName,"Coordinate convention: X=x; Y=-y; feet; top=z+height","Material and assembly are schematic; review before use."};
            var logPath=Path.Combine(Path.GetTempPath(),"MEMO-Native-Floors-"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".txt");
            File.WriteAllLines(logPath,report); // prove the report destination is writable before edits
            if(TaskDialog.Show("MEMO Native Floors", "Create supported horizontal slabs as editable native floors?\n"+slabs.Count+" source slab records. Use a clean project or linked IFC, not an opened IFC with duplicate geometry. Complex geometry is skipped. No imported geometry is removed.",TaskDialogCommonButtons.Yes|TaskDialogCommonButtons.No)!=TaskDialogResult.Yes)return Result.Cancelled;
            int made=0,skipped=0,existing=0;
            foreach(var e in slabs){
                var id=Str(e,"id"); var raw=e.GetProperty("level").GetInt32(); int index=0;
                foreach(var p in e.GetProperty("parts").EnumerateArray()){
                    var key=Prefix+id+":"+(index++);
                    if(seen.Contains(key)){existing++;report.Add("EXISTS "+key);continue;}
                    if(HasGeometry(p,"topPolygon")||HasGeometry(p,"topHoles")||HasGeometry(p,"elevations")){skipped++;report.Add("REVIEW "+key+" non-prismatic or varying-elevation geometry");continue;}
                    using var tx=new Transaction(doc,"MEMO "+id);
                    try{
                        double z=Num(p,"z"),h=Num(p,"height");
                        if(!double.IsFinite(z)||!double.IsFinite(h)||h<=0)throw new InvalidDataException("Invalid elevation/thickness");
                        var loops=new List<CurveLoop>{Loop(p.GetProperty("polygon"),true,data.Application.Application.ShortCurveTolerance)};
                        if(p.TryGetProperty("holes",out var holes))foreach(var hole in holes.EnumerateArray())loops.Add(Loop(hole,false,data.Application.Application.ShortCurveTolerance));
                        if(tx.Start()!=TransactionStatus.Started)throw new InvalidOperationException("Cannot start transaction");
                        var level=LevelAt(doc,raw*floorHeight,raw);
                        var type=TypeAt(doc,seed,h);
                        var floor=Floor.Create(doc,loops,type.Id,level.Id);
                        var offset=floor.get_Parameter(BuiltInParameter.FLOOR_HEIGHTABOVELEVEL_PARAM)??throw new InvalidOperationException("No floor offset");
                        if(!offset.Set(z+h-level.ProjectElevation))throw new InvalidOperationException("Cannot set floor elevation");
                        var marker=floor.get_Parameter(BuiltInParameter.ALL_MODEL_INSTANCE_COMMENTS)??throw new InvalidOperationException("No source ID parameter");
                        if(!marker.Set(key))throw new InvalidOperationException("Cannot persist source ID");
                        doc.Regenerate();
                        var bounds=floor.get_BoundingBox(null)??throw new InvalidOperationException("Missing floor bounds");
                        if(Math.Abs(bounds.Max.Z-(z+h))>Tol || Math.Abs(bounds.Min.Z-z)>Tol)throw new InvalidOperationException("Vertical geometry verification failed");
                        if(tx.Commit()!=TransactionStatus.Committed)throw new InvalidOperationException("Transaction not committed");
                        made++;seen.Add(key);report.Add("CREATED "+key+" RevitId="+floor.Id);
                    }catch(Exception ex){
                        if(tx.GetStatus()==TransactionStatus.Started)tx.RollBack();
                        skipped++;report.Add("REVIEW "+key+" "+ex.Message);
                    }
                }
            }
            report.Add($"Created {made}; existing {existing}; review {skipped}");
            File.WriteAllLines(logPath,report);
            TaskDialog.Show("MEMO Native Floors",$"Created: {made}\nAlready imported: {existing}\nNeeds review: {skipped}\nReport: {logPath}");
            return Result.Succeeded;
        }catch(Exception ex){message=ex.Message;return Result.Failed;}
    }
}
