using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;

[assembly: System.Reflection.AssemblyTitle("Raphael Sensei")]
[assembly: System.Reflection.AssemblyProduct("Raphael Sensei")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.1.0-beta.1")]
[assembly: System.Reflection.AssemblyVersion("0.1.0.9")]
partial class Shelf : Form {
    const string Brand="Raphael Sensei";
    static readonly string home=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string root=File.Exists(Path.Combine(home,"desktop.mjs")) ? home : Path.Combine(home,"MangaLocal"); // Existing installations keep their books here.
    static readonly string books=Path.Combine(root,"books");
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    static readonly Color teal=Color.FromArgb(41,88,174);
    static readonly Color ink=Color.FromArgb(22,35,62);
    readonly ListBox titles=new ListBox();
    readonly ComboBox mode=new ComboBox();
    string activeBook,activeTitle;
    readonly Dictionary<string,Bitmap> tiles=new Dictionary<string,Bitmap>();
    readonly ComboBox lettering=new ComboBox();
    readonly ListBox chapters=new ListBox();
    readonly Label status=new Label();
    readonly TextBox log=new TextBox();
    readonly Button read=ActionButton("Read",true);
    readonly Button add=ActionButton("Import and translate",true);
    readonly Button create=ActionButton("New series");
    readonly Button run=ActionButton("Translate pending");
    readonly Button output=ActionButton("Output folder");
    readonly Button input=ActionButton("Input folder");
    readonly Button refresh=ActionButton("Refresh");
    bool busy;
    class Series {
        public string Folder,Title,Cover;
        public override string ToString(){return Title;}
    }
    class Chapter {
        public string Title;
        public string[] Files;
        public override string ToString(){return Title+"     /     "+Files.Length+(Files.Length==1?" page":" pages");}
    }
    Series Selected {get{return titles.SelectedItem as Series;}}
    Chapter Choice {get{return chapters.SelectedItem as Chapter;}}
    static Button ActionButton(string text,bool primary=false){
        var b=new Button{Text=text,AutoSize=true,Height=36,Padding=new Padding(9,4,9,4),
            BackColor=primary?teal:Color.White,ForeColor=primary?Color.White:ink,FlatStyle=FlatStyle.Flat};
        b.FlatAppearance.BorderColor=primary?teal:Color.LightGray;
        return b;
    }
    static FlowLayoutPanel Row(params Control[] controls){
        var p=new FlowLayoutPanel{Dock=DockStyle.Fill,AutoSize=true,WrapContents=false,Margin=Padding.Empty};
        p.Controls.AddRange(controls);
        return p;
    }
    static Label Caption(string text,float size){
        return new Label{Text=text,AutoSize=true,Font=new Font("Segoe UI",size,FontStyle.Bold),Margin=new Padding(3,8,3,7)};
    }
    static TableLayoutPanel Stack(params Control[] controls){
        var panel=new TableLayoutPanel{ColumnCount=1,RowCount=controls.Length,Dock=DockStyle.Fill};
        panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
        for(int i=0;i<controls.Length;i++){
            panel.RowStyles.Add(controls[i] is ListBox || controls[i] is Panel && !(controls[i] is FlowLayoutPanel)
                ?new RowStyle(SizeType.Percent,100):new RowStyle(SizeType.AutoSize));
            panel.Controls.Add(controls[i],0,i);
        }
        return panel;
    }
    static void Safe(Action action){
        try{action();}catch(Exception ex){MessageBox.Show(ex.Message,Brand,MessageBoxButtons.OK,MessageBoxIcon.Warning);}
    }
    static void RefreshHardware(){
        var node=Path.Combine(root,@"runtime\node-v24.24.0-win-x64\node.exe");
        if(!File.Exists(node)||!File.Exists(Path.Combine(root,@"lib\device.mjs")))return;
        var start=new ProcessStartInfo(node,"lib/device.mjs"){
            WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true};
        start.EnvironmentVariables["TEMP"]=start.EnvironmentVariables["TMP"]=Directory.CreateDirectory(Path.Combine(root,@"runtime\temp")).FullName;
        using(var check=Process.Start(start)){}
    }
    public Shelf(){
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);Text=Brand;StartPosition=FormStartPosition.CenterScreen;
        Font=new Font("Segoe UI",11);ForeColor=ink;BackColor=Color.FromArgb(244,247,249);
        Padding=new Padding(22);MinimumSize=new Size(780,600);Size=new Size(900,690);
        mode.DropDownStyle=ComboBoxStyle.DropDownList;
        mode.Items.AddRange(new string[]{"Quality","Fast"});
        mode.SelectedIndex=0;
        mode.AccessibleName="Translation mode";
        chapters.IntegralHeight=false;chapters.BorderStyle=BorderStyle.FixedSingle;
        chapters.Font=new Font("Segoe UI",13);chapters.ForeColor=ink;chapters.HorizontalScrollbar=true;
        status.AutoSize=true;status.Margin=new Padding(3,10,3,8);status.ForeColor=teal;
        log.Multiline=true;log.Height=90;log.ReadOnly=true;
        log.BackColor=Color.White;log.ScrollBars=ScrollBars.Vertical;log.Font=new Font("Consolas",10);
        lettering.DropDownStyle=ComboBoxStyle.DropDownList;
        lettering.Width=168;lettering.Margin=new Padding(8,8,3,3);
        lettering.AccessibleName="Lettering for new pages";
        lettering.Items.AddRange(new string[]{"Manga lettering","Classic lettering"});
        lettering.SelectedIndex=0;
        var config=Path.Combine(root,"settings.json");
        if(File.Exists(config)){
            var settings=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(config));
            object value;
            if(settings.TryGetValue("profile",out value)&&Convert.ToString(value)=="fast")mode.SelectedIndex=1;
            if(settings.TryGetValue("lettering",out value)&&Convert.ToString(value)=="classic")lettering.SelectedIndex=1;
        }
        StyleLibrary();
        phone.Click+=(s,e)=>Safe(Pair);
        FormClosed+=(s,e)=>StopPhone();
        titles.SelectedIndexChanged+=(s,e)=>Safe(Reload);
        chapters.SelectedIndexChanged+=(s,e)=>read.Enabled=Choice!=null;
        create.Click+=(s,e)=>Safe(NewSeries);
        add.Click+=(s,e)=>Safe(Pick);
        run.Click+=(s,e)=>Safe(()=>Translate(new string[0]));
        input.Click+=(s,e)=>Safe(()=>Open("input"));
        output.Click+=(s,e)=>Safe(()=>Open("output"));
        refresh.Click+=(s,e)=>Safe(()=>LoadBooks(Selected==null?null:Selected.Folder));
        read.Click+=(s,e)=>Safe(Read);
        chapters.DoubleClick+=(s,e)=>Safe(Read);
        chapters.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Enter)Safe(Read);};
        AllowDrop=true;
        DragEnter+=(s,e)=>e.Effect=!busy&&e.Data.GetDataPresent(DataFormats.FileDrop)?DragDropEffects.Copy:DragDropEffects.None;
        DragDrop+=(s,e)=>Safe(()=>Translate((string[])e.Data.GetData(DataFormats.FileDrop)));
        FormClosing+=(s,e)=>{if(busy){e.Cancel=true;MessageBox.Show("Translation is running. Please wait until it finishes.");}};
        if(!File.Exists(Path.Combine(root,"desktop.mjs")))throw new IOException("Extract the Raphael Sensei Windows ZIP and run 01_Setup.cmd first.");
        Directory.CreateDirectory(books);
        LoadBooks(null);
    }
    void LoadBooks(string preferred){
        titles.Items.Clear();
        foreach(var tile in tiles.Values)tile.Dispose();
        tiles.Clear();
        foreach(var dir in Directory.GetDirectories(books).OrderByDescending(d=>Directory.GetLastWriteTimeUtc(Path.Combine(d,"output")))){
            var id=Path.GetFileName(dir);
            var file=Path.Combine(dir,"series.json");
            if(id=="benchmark"||!Regex.IsMatch(id,@"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$")||!File.Exists(file))continue;
            try{
                var data=json.Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
                string outputDir=Path.Combine(dir,"output");
                var cover=Directory.Exists(outputDir)?Directory.EnumerateFiles(outputDir,"*.png").OrderBy(n=>SortKey(n)).FirstOrDefault():null;
                titles.Items.Add(new Series{Folder=dir,Cover=cover,Title=data.ContainsKey("title")?Convert.ToString(data["title"]):id});
            }catch(Exception ex){log.AppendText(id+"   "+ex.Message+Environment.NewLine);}
        }
        titles.SelectedItem=titles.Items.Cast<Series>().FirstOrDefault(t=>t.Folder==preferred);
        if(Selected==null&&titles.Items.Count>0)titles.SelectedIndex=0;
        Reload();
    }
    static string SortKey(string name){
        return Regex.Replace(name,@"\d+",m=>m.Value.PadLeft(12,'0'));
    }
    static string GroupName(string file){
        string name=Path.GetFileNameWithoutExtension(file);
        var match=Regex.Match(name,@"^(.*)-[0-9a-f]{12}-\d{4}-[0-9a-f]{7}-(quality|fast)$");
        return (match.Success?match.Groups[1].Value:"Loose pages")+"    ("+
               (name.EndsWith("-fast")?"Fast":"Quality")+")";
    }
    void Reload(){
        try{LoadChapters();}finally{ShowEmptyState();}
    }
    void LoadChapters(){
        var old=Choice;
        ClearCovers();chapters.Items.Clear();
        read.Enabled=false;
        input.Enabled=run.Enabled=Selected!=null&&!busy;
        output.Enabled=Selected!=null;
        if(!busy)status.Text=Selected==null?"Create a series to start.":"Drop a ZIP, CBZ or image here to translate it.";
        if(Selected==null)return;
        var dir=Path.Combine(Selected.Folder,"output");
        if(!Directory.Exists(dir))return;
        foreach(var group in Directory.GetFiles(dir,"*.png")
            .Where(f=>Regex.IsMatch(f,@"-(quality|fast)\.png$"))
            .OrderBy(f=>SortKey(Path.GetFileName(f))).GroupBy(GroupName)){
            var files=group.Select(f=>{
                var edit=Path.Combine(dir,"edited",Path.GetFileName(f));
                return File.Exists(edit)?edit:f;
            }).ToArray();
            var label=Regex.Replace(group.Key,@"^.*?(?:^|[ _.-])(?:chapter|ch)[ _.-]*(\d[\d._-]*)    \(", "Chapter $1    (",RegexOptions.IgnoreCase);
            if(chapters.Items.Cast<Chapter>().Any(c=>c.Title==label))label=group.Key;
            chapters.Items.Add(new Chapter{Title=label,Files=files});
        }
        if(chapters.Items.Count>0){
            string marker=Path.Combine(Selected.Folder,"reading.txt");
            string saved=File.Exists(marker)?File.ReadAllText(marker):"";
            chapters.SelectedItem=chapters.Items.Cast<Chapter>().FirstOrDefault(c=>c.Files.Any(f=>Path.GetFileName(f)==saved))
                ??chapters.Items.Cast<Chapter>().FirstOrDefault(c=>old!=null&&c.Title==old.Title);
            if(Choice==null)chapters.SelectedIndex=chapters.Items.Count-1;
        }
    }
    void NewSeries(){
        using(var dialog=new Form{Icon=this.Icon,Text=Brand+"   /   New series",Font=Font,ClientSize=new Size(440,136),StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
            var field=new TextBox{Width=390,Left=20,Top=20,MaxLength=120};
            var ok=ActionButton("Create",true);ok.Location=new Point(20,68);ok.DialogResult=DialogResult.OK;
            dialog.Controls.AddRange(new Control[]{field,ok});dialog.AcceptButton=ok;
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            var title=field.Text.Trim();
            if(title=="")return;
            foreach(Series existing in titles.Items)
                if(String.Equals(existing.Title,title,StringComparison.OrdinalIgnoreCase)){titles.SelectedItem=existing;return;}
            var slug=Regex.Replace(title.Normalize(NormalizationForm.FormKD).ToLowerInvariant(),"[^a-z0-9]+","-").Trim('-');
            if(slug=="")slug="series";
            string hash;
            using(var sha=SHA256.Create())hash=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(title))).Replace("-","").ToLowerInvariant().Substring(0,7);
            var dir=Path.Combine(books,slug.Substring(0,Math.Min(42,slug.Length))+"-"+hash);
            if(Directory.Exists(dir))throw new IOException("That series folder already exists.");
            foreach(var name in new[]{"input","output","corrections"})Directory.CreateDirectory(Path.Combine(dir,name));
            File.WriteAllText(Path.Combine(dir,"series.json"),json.Serialize(new {title=title,notes="",glossary=new {},approved=new {},soundEffects=new {}}));
            LoadBooks(dir);
        }
    }
    void Open(string name){
        var dir=Path.Combine(Selected.Folder,name);Directory.CreateDirectory(dir);
        Process.Start(new ProcessStartInfo(dir){UseShellExecute=true});
    }
    void Pick(){
        using(var d=new OpenFileDialog{Multiselect=true,Filter="Chapters and pages|*.zip;*.cbz;*.jpg;*.jpeg;*.png;*.webp"}){
            if(d.ShowDialog(this)==DialogResult.OK)Translate(d.FileNames);
        }
    }
    void Translate(string[] files,Series remote=null,string requested=null){
        if(busy)return;
        if(remote==null&&Selected==null)NewSeries();
        var target=remote??Selected;
        var fast=requested!=null?requested=="fast":mode.SelectedIndex==1;
        if(target==null)return;
        if(remote==null&&files.Length>0&&MessageBox.Show(this,"Import "+files.Length+" file(s) into "+target.Title+" and translate pending pages?","Confirm series",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
        var rt=Path.Combine(root,@"runtime\node-v24.24.0-win-x64");
        var node=Path.Combine(rt,"node.exe");
        if(!File.Exists(node))throw new IOException("Run 01_Setup.cmd first.");
        var manifest=json.Deserialize<Dictionary<string,Dictionary<string,object>>>(File.ReadAllText(Path.Combine(root,"assets.json")));
        string key=fast?"2B.":"9B.";
        var model=manifest.Keys.First(k=>k.Contains(key));
        var localModel=new FileInfo(Path.Combine(root,"models",model));
        if(!localModel.Exists||localModel.Length!=Convert.ToInt64(manifest[model]["size"])){
            if(remote!=null)throw new IOException("Run setup for "+requested+" mode.");
            MessageBox.Show(this,"Run 01_Setup.cmd and choose "+(fast?"3 for Fast.":"2 for Quality.")+" Setup checks existing files first.",Brand);
            return;
        }
        var preset=lettering.SelectedIndex==1?"classic":"manga";
        var profile=fast?"fast":"quality";
        activeBook=target.Folder;activeTitle=target.Title;
        var start=new ProcessStartInfo(node,"desktop.mjs "+Path.GetFileName(activeBook)+" "+preset+" "+profile){
            WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
        var env=start.EnvironmentVariables;
        env["PATH"]=rt+";"+env["PATH"];
        env["TEMP"]=env["TMP"]=Directory.CreateDirectory(Path.Combine(root,@"runtime\temp")).FullName;
        var payload=Encoding.UTF8.GetBytes(json.Serialize(files));
        busy=true;
        mode.Enabled=lettering.Enabled=create.Enabled=add.Enabled=run.Enabled=input.Enabled=false;
        status.Text="Translating into "+target.Title+". You can read saved pages while you wait.";
        log.Clear();log.Visible=true;
        log.AppendText("Starting "+profile+" mode for "+activeTitle+"."+Environment.NewLine);
        var worker=new System.ComponentModel.BackgroundWorker();
        worker.DoWork+=(s,e)=>{
            using(var p=new Process{StartInfo=start}){
                Action<string,bool> line=(data,error)=>{if(data!=null)BeginInvoke(new Action(()=>{
                    if(log.TextLength>24000)log.Clear();
                    Report(data,error);
                }));};
                p.OutputDataReceived+=(o,a)=>line(a.Data,false);p.ErrorDataReceived+=(o,a)=>line(a.Data,true);
                p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();
                using(var stream=p.StandardInput.BaseStream)stream.Write(payload,0,payload.Length);
                p.WaitForExit();e.Result=p.ExitCode;
            }
        };
        worker.RunWorkerCompleted+=(s,e)=>BeginInvoke(new Action(()=>{
            busy=false;mode.Enabled=lettering.Enabled=create.Enabled=add.Enabled=true;
            var current=Selected==null?activeBook:Selected.Folder;
            Safe(()=>LoadBooks(current));
            if(e.Error!=null)log.AppendText(e.Error.Message);
            status.Text=e.Error!=null||(int)e.Result!=0?"Translation stopped. Check the message below.":
                "Finished processing "+activeTitle+".";
            if(e.Error!=null||(int)e.Result!=0)log.Visible=true;
            if(reportPhone!=null){
                reportPhone(e.Error==null&&(int)e.Result==0?"Finished":"Failed. See Activity on the computer.",true);
                reportPhone=null;
            }
            worker.Dispose();
            if(waiting!=null&&host!=null){var job=waiting;waiting=null;ReceivePhone(host,job);}
        }));
        worker.RunWorkerAsync();
    }
    void Report(string line,bool error){
        if(reportPhone!=null&&line!=null&&line.StartsWith("Page "))reportPhone(line,false);
        if(String.IsNullOrWhiteSpace(line))return;
        if(line.StartsWith("Page ")&&line.Contains(" saved.")){
            if(Selected!=null&&Selected.Folder==activeBook)Safe(Reload);
            status.Text=activeTitle+"   /   "+line;
        }else if(line.StartsWith("Translating "))status.Text=activeTitle+"   /   "+line;
        else if(line.StartsWith("No new pages"))line="All pages already have this translation.";
        else if(line.StartsWith("Place PNG"))line="Import a chapter to start translating.";
        else if(!error&&!line.StartsWith("GPU memory: ")&&!line.StartsWith("Hardware: ")&&!line.StartsWith("Translation backend: ")&&!line.StartsWith("Visual review: "))return;
        log.AppendText(line+Environment.NewLine);
    }
    sealed class CanvasPage : Panel {
        public Bitmap Image;
        public Action<int> Turn;
        public Action<int> Percent;
        float zoom=1, dx, dy;
        bool wide, moved;
        Point anchor;
        float startX,startY;
        public CanvasPage(){DoubleBuffered=true;Dock=DockStyle.Fill;ResizeRedraw=true;TabStop=true;}
        float ScaleForPage(){
            float width=ClientSize.Width/(float)Image.Width;
            return Math.Max(.001f,wide?width:Math.Min(width,ClientSize.Height/(float)Image.Height))*zoom;
        }
        void UpdateView(){
            if(Image==null)return;
            var k=ScaleForPage();
            float x=Math.Max(0,(k*Image.Width-Width)/2),y=Math.Max(0,(k*Image.Height-Height)/2);
            dx=Math.Min(x,Math.Max(-x,dx));dy=Math.Min(y,Math.Max(-y,dy));
            Cursor=x+y>0?Cursors.Hand:Cursors.Default;
            Percent((int)Math.Round(zoom*100));Invalidate();
        }
        public void Home(bool width){
            wide=width;zoom=1;TopOfPage();
        }
        public void TopOfPage(){dx=0;dy=float.MaxValue;UpdateView();}
        public void Zoom(float step,int x,int y){
            if(Image==null)return;
            var old=zoom;zoom=Math.Max(.5f,Math.Min(8,zoom*step));
            dx=(dx-x)*zoom/old+x;dy=(dy-y)*zoom/old+y;UpdateView();Focus();
        }
        public void ReloadImage(string file,bool keep){
            using(var stream=File.OpenRead(file))
            using(var src=System.Drawing.Image.FromStream(stream)){
                var old=Image;Image=new Bitmap(src);if(old!=null)old.Dispose();
            }
            if(keep)UpdateView();else TopOfPage();
        }
        protected override void OnPaint(PaintEventArgs e){
            if(Image==null)return;
            var k=ScaleForPage();float w=Image.Width*k,h=Image.Height*k;
            e.Graphics.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            e.Graphics.DrawImage(Image,(Width-w)/2+dx,(Height-h)/2+dy,w,h);
        }
        protected override void OnResize(EventArgs e){base.OnResize(e);UpdateView();}
        protected override void OnMouseDown(MouseEventArgs e){
            if(e.Button!=MouseButtons.Left)return;
            Focus();Capture=true;moved=false;anchor=e.Location;startX=dx;startY=dy;
        }
        protected override void OnMouseMove(MouseEventArgs e){
            if(!Capture||e.Button!=MouseButtons.Left)return;
            int x=e.X-anchor.X,y=e.Y-anchor.Y;
            if(!moved&&Math.Abs(x)+Math.Abs(y)<5)return;
            moved=true;dx=startX+x;dy=startY+y;UpdateView();
        }
        protected override void OnMouseUp(MouseEventArgs e){
            if(e.Button!=MouseButtons.Left||!Capture)return;
            Capture=false;
            if(!moved&&Math.Abs(e.X-anchor.X)+Math.Abs(e.Y-anchor.Y)<5)Turn(e.X<Width/2?-1:1);
        }
        protected override void OnMouseWheel(MouseEventArgs e){
            if((ModifierKeys&Keys.Control)!=0)Zoom(e.Delta>0?1.25f:.8f,e.X-Width/2,e.Y-Height/2);
            else {dy+=e.Delta;UpdateView();}
        }
        protected override void Dispose(bool disposing){if(disposing&&Image!=null)Image.Dispose();base.Dispose(disposing);}
    }
    void Read(){
        if(Choice==null)return;
        var pages=Choice.Files;
        var folder=Selected.Folder;
        var dir=Path.Combine(folder,"output");
        var group=GroupName(pages[0]);
        var marker=Path.Combine(folder,"reading.txt");
        var last=File.Exists(marker)?File.ReadAllText(marker):"";
        int index=Math.Max(0,Array.FindIndex(pages,f=>Path.GetFileName(f)==last));
        using(var view=new Form{Icon=this.Icon,Text=Brand+"   /   "+Selected.Title+"   /   "+Choice.Title,Font=Font,WindowState=FormWindowState.Maximized,BackColor=ink,KeyPreview=true,MinimumSize=new Size(650,430)}){
            var prev=ActionButton("Previous");var next=ActionButton("Next");var fit=ActionButton("Fit width");
            var close=ActionButton("Library");var scan=ActionButton("Refresh");
            var minus=ActionButton("−");var plus=ActionButton("+");var reset=ActionButton("Reset");
            minus.AccessibleName="Zoom out";plus.AccessibleName="Zoom in";
            var count=Caption("",12);count.ForeColor=Color.White;
            var level=Caption("100%",11);level.ForeColor=Color.White;
            var page=new CanvasPage();
            page.Percent=n=>level.Text=n+"%";
            var tools=Row(prev,count,next,scan,minus,level,plus,fit,reset,close);
            foreach(var button in tools.Controls.OfType<Button>()){
                button.MinimumSize=new Size(42,38);button.Size=new Size(42,38);button.Padding=new Padding(6,3,6,3);
            }
            tools.WrapContents=true;
            view.Controls.Add(Stack(tools,page));
            Action<int,bool> show=(delta,rescan)=>Safe(()=>{
                var list=pages;
                int pos=Math.Min(pages.Length-1,Math.Max(0,index+delta));
                var current=Path.GetFileName(pages[index]);
                if(rescan){
                    list=Directory.GetFiles(dir,"*.png").Where(f=>GroupName(f)==group&&Regex.IsMatch(f,@"-(quality|fast)\.png$"))
                      .OrderBy(f=>SortKey(Path.GetFileName(f))).Select(f=>{
                        var edit=Path.Combine(dir,"edited",Path.GetFileName(f));
                        return File.Exists(edit)?edit:f;
                      }).ToArray();
                    if(list.Length==0)throw new IOException("This chapter has no saved pages.");
                    pos=Array.FindIndex(list,f=>Path.GetFileName(f)==current);
                    if(pos<0)pos=Math.Min(index,list.Length-1);
                }
                page.ReloadImage(list[pos],rescan&&Path.GetFileName(list[pos])==current);
                pages=list;index=pos;
                count.Text=(index+1)+" / "+pages.Length;
                prev.Enabled=index>0;next.Enabled=index<pages.Length-1;page.Focus();
            });
            page.Turn=d=>show(d,false);
            prev.Click+=(s,e)=>show(-1,false);next.Click+=(s,e)=>show(1,false);
            scan.Click+=(s,e)=>show(0,true);
            minus.Click+=(s,e)=>page.Zoom(.8f,0,0);plus.Click+=(s,e)=>page.Zoom(1.25f,0,0);
            fit.Click+=(s,e)=>{page.Home(true);page.Focus();};
            reset.Click+=(s,e)=>{page.Home(false);page.Focus();};
            close.Click+=(s,e)=>view.Close();
            view.KeyDown+=(s,e)=>{
                if(e.KeyCode==Keys.Escape)view.Close();
                else if(e.KeyCode==Keys.Right||e.KeyCode==Keys.PageDown)show(1,false);
                else if(e.KeyCode==Keys.Left||e.KeyCode==Keys.PageUp)show(-1,false);
                else if(e.KeyCode==Keys.F5)show(0,true);
                else if(e.KeyCode==Keys.Oemplus||e.KeyCode==Keys.Add)page.Zoom(1.25f,0,0);
                else if(e.KeyCode==Keys.OemMinus||e.KeyCode==Keys.Subtract)page.Zoom(.8f,0,0);
                else if(e.KeyCode==Keys.D0||e.KeyCode==Keys.NumPad0)page.Home(false);
                else return;
                e.SuppressKeyPress=true;
            };
            view.Shown+=(s,e)=>show(0,false);
            view.ShowDialog(this);
            if(page.Image!=null)File.WriteAllText(marker,Path.GetFileName(pages[index]));
        }
    }
    readonly Button phone=ActionButton("Phone");
    Process host;
    Form pairing;
    Dictionary<string,string> waiting;
    Action<string,bool> reportPhone;
    void StopPhone(){
        waiting=null;
        if(host!=null){
            try{host.StandardInput.Close();}catch{}
            host=null;
        }
        phone.Text="Phone";
    }
    void SendPhone(Process p,string id,string status,bool done){
        if(p!=host)return;
        try{p.StandardInput.WriteLine(json.Serialize(new {id=id,status=status,done=done}));}catch(IOException){}
    }
    void ReceivePhone(Process p,Dictionary<string,string> request){
        if(busy){waiting=request;return;}
        var series=titles.Items.Cast<Series>().FirstOrDefault(t=>Path.GetFileName(t.Folder)==request["book"]);
        if(series==null){SendPhone(p,request["id"],"Refresh the desktop library.",true);return;}
        try{
            reportPhone=(message,done)=>SendPhone(p,request["id"],message,done);
            Translate(new[]{request["file"]},series,request["mode"]);
            reportPhone("Translating",false);
        }catch(Exception ex){
            reportPhone=null;
            SendPhone(p,request["id"],"Check setup and the selected series.",true);
            log.AppendText(ex.Message+Environment.NewLine);
        }
    }
    void Pair(){
        if(pairing!=null){pairing.Show();pairing.Activate();return;}
        var dialog=new Form{Text="Phone and tablet",Icon=Icon,Font=Font,ClientSize=new Size(490,535),StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false};
        pairing=dialog;
        var addresses=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList};
        foreach(var nic in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==System.Net.NetworkInformation.OperationalStatus.Up).OrderBy(n=>n.NetworkInterfaceType==System.Net.NetworkInformation.NetworkInterfaceType.Wireless80211?0:1)){
            foreach(var item in nic.GetIPProperties().UnicastAddresses){
                var ip=item.Address.ToString();
                if(item.Address.AddressFamily==System.Net.Sockets.AddressFamily.InterNetwork&&Regex.IsMatch(ip,@"^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)"))addresses.Items.Add(ip+"   "+nic.Name);
            }
        }
        addresses.Items.Add("127.0.0.1   This computer only");addresses.SelectedIndex=0;
        var help=new Label{Text="Use trusted home WiFi. Anyone with this link can read and upload. HTTP traffic is unencrypted."};
        var toggle=ActionButton("Start sharing",true);
        var qr=new PictureBox{SizeMode=PictureBoxSizeMode.CenterImage,BackColor=Color.White};
        var link=new TextBox{ReadOnly=true};
        var copy=ActionButton("Copy link");
        var detail=new Label{Text="Select your network and start sharing."};
        help.SetBounds(18,12,455,54);addresses.SetBounds(18,70,275,32);toggle.Location=new Point(306,63);
        qr.SetBounds(94,117,302,302);link.SetBounds(18,434,333,32);copy.Location=new Point(358,427);detail.SetBounds(18,479,460,52);
        dialog.Controls.AddRange(new Control[]{help,addresses,toggle,qr,link,copy,detail});
        copy.Click+=(s,e)=>{if(link.TextLength>0)Safe(()=>Clipboard.SetText(link.Text));};
        Action stop=()=>{
            StopPhone();toggle.Text="Start sharing";addresses.Enabled=true;link.Clear();
            if(qr.Image!=null){qr.Image.Dispose();qr.Image=null;}
            detail.Text="Sharing stopped. Check pending uploads before trying again.";
        };
        toggle.Click+=(s,e)=>Safe(()=>{
            if(host!=null){stop();return;}
            var rt=Path.Combine(root,@"runtime\node-v24.24.0-win-x64");
            var start=new ProcessStartInfo(Path.Combine(rt,"node.exe"),"lib/phone.mjs "+addresses.Text.Split(' ')[0]){
                WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
                RedirectStandardOutput=true,StandardOutputEncoding=Encoding.UTF8};
            var p=new Process{StartInfo=start,EnableRaisingEvents=true};
            p.OutputDataReceived+=(o,a)=>{
                if(a.Data==null||IsDisposed||!IsHandleCreated)return;
                BeginInvoke(new Action(()=>Safe(()=>{
                    if(host!=p)return;
                    var msg=json.Deserialize<Dictionary<string,string>>(a.Data);
                    if(msg.ContainsKey("error")){stop();detail.Text=msg["error"];return;}
                    if(msg.ContainsKey("book")){ReceivePhone(p,msg);return;}
                    link.Text=msg["link"];detail.Text="Scan on the same WiFi. Close this window to keep sharing. Use Stop sharing to disconnect.";
                    if(msg["qr"]==""){detail.Text="Open the copied link on your other device.";return;}
                    var rows=msg["qr"].Split('/');int unit=300/(rows.Length+8);
                    var img=new Bitmap(unit*(rows.Length+8),unit*(rows.Length+8));
                    using(var g=Graphics.FromImage(img)){
                        g.Clear(Color.White);
                        for(int y=0;y<rows.Length;y++)for(int x=0;x<rows.Length;x++)
                            if(rows[y][x]=='1')g.FillRectangle(Brushes.Black,(x+4)*unit,(y+4)*unit,unit,unit);
                    }
                    qr.Image=img;
                })));
            };
            p.Exited+=(o,a)=>{
                if(!IsDisposed&&IsHandleCreated)BeginInvoke(new Action(()=>{if(host==p){stop();detail.Text="Sharing ended. Check your network and setup.";}p.Dispose();}));
            };
            p.Start();host=p;p.BeginOutputReadLine();phone.Text="Sharing";toggle.Text="Stop sharing";addresses.Enabled=false;
            detail.Text="Starting sharing...";
        });
        dialog.FormClosing+=(s,e)=>{if(host!=null&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;dialog.Hide();}};
        dialog.FormClosed+=(s,e)=>pairing=null;
        dialog.Show(this);
    }
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main(string[] args){
        if(args.Length==1&&args[0]=="--refresh-hardware"){RefreshHardware();return;}
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using(var locker=new System.Threading.Mutex(true,@"Local\RaphaelSenseiDesktop",out first)){
            if(!first){MessageBox.Show(Brand+" is already open.");return;}
            Safe(RefreshHardware);
            Safe(()=>Application.Run(new Shelf()));
        }
    }
}
