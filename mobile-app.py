#!/usr/bin/env python3
"""Orriphael Launcher — desktop control panel."""
import os,sys,time,socket,threading,subprocess,webbrowser
from pathlib import Path
try:
    import tkinter as tk
    from tkinter import ttk,messagebox,scrolledtext
    TK=True
except ImportError:
    TK=False
try:
    import qrcode
    QR=True
except ImportError:
    QR=False

APP_TITLE="Orriphael · Divine Music Studio"
APP_VER="4.0.0"
HOST="127.0.0.1"
PORT=5000
APP_URL=f"http://{HOST}:{PORT}"
HEALTH=f"{APP_URL}/health"
DASH=f"{APP_URL}/orriphael-dashboard"
BASE=Path(__file__).resolve().parent
APP_PY=BASE/"app.py"
LOG=BASE/"orriphael.log"
C_BG="#0a0a12";C_PANEL="#14141e";C_LINE="#2a2a3a";C_GOLD="#d4af37"
C_TEXT="#e6e1d5";C_DIM="#8a8478";C_OK="#3ddc84";C_WARN="#ffd166";C_ERR="#ff5a5a"

class ServerController:
    def __init__(self):
        self.proc=None;self._stop=threading.Event()
        self.on_log=None;self.on_status=None
    def port_free(self,timeout=.3):
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            return s.connect_ex((HOST,PORT))!=0
    def wait_port(self,max_s=15):
        t0=time.time()
        while time.time()-t0<max_s:
            if not self.port_free():return True
            time.sleep(.25)
        return False
    def start(self):
        if not APP_PY.exists():
            self._status("error",f"app.py not found");return False
        if not self.port_free():
            self._status("warn",f"Port {PORT} in use");return True
        cmd=[sys.executable,str(APP_PY)]
        self._status("starting",f"Booting: {' '.join(cmd)}")
        self._log("→ "+" ".join(cmd))
        try:
            cf=0
            if os.name=="nt":cf=subprocess.CREATE_NEW_PROCESS_GROUP
            self.proc=subprocess.Popen(cmd,cwd=str(BASE),stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,bufsize=1,universal_newlines=True,creationflags=cf)
        except Exception as e:
            self._status("error",f"Failed: {e}");return False
        self._stop.clear()
        threading.Thread(target=self._pump,daemon=True).start()
        if self.wait_port(20):
            self._status("ok",f"Online at {APP_URL}");return True
        self._status("error","Timeout");return False
    def _pump(self):
        if not self.proc or not self.proc.stdout:return
        for line in iter(self.proc.stdout.readline,""):
            if self._stop.is_set():break
            self._log(line.rstrip())
        try:
            code=self.proc.wait(timeout=1)
            self._log(f"[server exited {code}]")
            self._status("stopped",f"Server exited ({code})")
        except Exception:pass
    def stop(self):
        self._stop.set()
        if self.proc and self.proc.poll() is None:
            self._log("→ Stopping…")
            try:
                self.proc.terminate();self.proc.wait(timeout=5)
            except Exception:
                try:self.proc.kill()
                except Exception:pass
            self._log("→ Stopped")
            self._status("stopped","Server stopped")
    def running(self):return self.proc is not None and self.proc.poll() is None
    def _log(self,m):
        if self.on_log:
            try:self.on_log(m)
            except Exception:pass
    def _status(self,s,m):
        if self.on_status:
            try:self.on_status(s,m)
            except Exception:pass

def run_cli():
    print("="*60);print(f"  {APP_TITLE}  ·  v{APP_VER}");print("="*60)
    srv=ServerController();srv.on_log=lambda m:print("[srv]",m)
    srv.on_status=lambda s,m:print(f"[{s}] {m}")
    if not srv.start():sys.exit(1)
    print(f"\n✅ {APP_URL}\n   Ctrl+C to stop.\n")
    try:
        while True:time.sleep(1)
    except KeyboardInterrupt:
        print("\n→ Shutting down…");srv.stop();sys.exit(0)

class OrriphaelLauncher:
    def __init__(self,root):
        self.root=root;self.server=ServerController()
        self.server.on_log=self._log;self.server.on_status=self._status
        self._ui()
        self.root.after(400,self._autostart)
    def _ui(self):
        self.root.title(APP_TITLE);self.root.geometry("720x560")
        self.root.configure(bg=C_BG)
        style=ttk.Style()
        try:style.theme_use("clam")
        except Exception:pass
        style.configure(".",background=C_BG,foreground=C_TEXT,fieldbackground=C_PANEL,font=("Helvetica",10))
        style.configure("TFrame",background=C_BG)
        style.configure("Panel.TFrame",background=C_PANEL,borderwidth=0)
        style.configure("TLabel",background=C_BG,foreground=C_TEXT)
        style.configure("Gold.TLabel",background=C_BG,foreground=C_GOLD,font=("Helvetica",15,"bold"))
        style.configure("Sub.TLabel",background=C_BG,foreground=C_DIM,font=("Helvetica",9))
        style.configure("TButton",background=C_PANEL,foreground=C_TEXT,borderwidth=0,padding=(12,8))
        style.map("TButton",background=[("active",C_LINE)],foreground=[("active","#ffd966")])
        style.configure("Gold.TButton",background=C_GOLD,foreground="#0a0a12",borderwidth=0,padding=(14,10),font=("Helvetica",10,"bold"))
        style.map("Gold.TButton",background=[("active","#ffd966")])
        h=ttk.Frame(self.root,style="TFrame");h.pack(fill="x",padx=20,pady=(18,4))
        ttk.Label(h,text="∞  Orriphael",style="Gold.TLabel").pack(anchor="w")
        ttk.Label(h,text="Divine Music Studio  ·  The Infinite Spiral of Sound",style="Sub.TLabel").pack(anchor="w")
        st=ttk.Frame(self.root,style="Panel.TFrame");st.pack(fill="x",padx=20,pady=(10,8))
        self.dot=tk.Canvas(st,width=14,height=14,bg=C_PANEL,highlightthickness=0)
        self.dot.pack(side="left",padx=(14,8),pady=10)
        self._did=self.dot.create_oval(2,2,12,12,fill=C_WARN,outline="")
        self.slabel=ttk.Label(st,text="Initialising…",style="TLabel")
        self.slabel.pack(side="left",pady=10)
        self.sdetail=ttk.Label(st,text="",style="Sub.TLabel")
        self.sdetail.pack(side="right",padx=14)
        act=ttk.Frame(self.root,style="TFrame");act.pack(fill="x",padx=20,pady=(4,4))
        ttk.Button(act,text="🌐 Open Dashboard",style="Gold.TButton",command=self._dash).pack(side="left",padx=(0,8))
        ttk.Button(act,text="🎹 Lab",command=lambda:self._open(APP_URL+"/orriphael-lab")).pack(side="left",padx=4)
        ttk.Button(act,text="🎙 Recorder",command=lambda:self._open(APP_URL+"/orriphael-recorder")).pack(side="left",padx=4)
        ttk.Button(act,text="🎼 Arranger",command=lambda:self._open(APP_URL+"/orriphael-arranger")).pack(side="left",padx=4)
        ttk.Button(act,text="🔄 Restart",command=self._restart).pack(side="left",padx=4)
        ttk.Button(act,text="⏹ Stop",command=self._stop).pack(side="right")
        act2=ttk.Frame(self.root,style="TFrame");act2.pack(fill="x",padx=20,pady=(0,12))
        ttk.Button(act2,text="📁 Projects",command=lambda:self._folder(BASE/"static"/"projects")).pack(side="left",padx=(0,6))
        ttk.Button(act2,text="🎵 Samples",command=lambda:self._folder(BASE/"static"/"audio"/"samples")).pack(side="left",padx=6)
        ttk.Button(act2,text="📜 Log",command=lambda:self._openfile(LOG)).pack(side="left",padx=6)
        ttk.Button(act2,text="📱 LAN QR",command=self._qr).pack(side="right")
        info=ttk.Frame(self.root,style="Panel.TFrame");info.pack(fill="x",padx=20,pady=(4,8))
        r=ttk.Frame(info,style="Panel.TFrame");r.pack(fill="x",padx=14,pady=10)
        ttk.Label(r,text="URL:",style="Sub.TLabel",background=C_PANEL).pack(side="left")
        self.url=tk.StringVar(value=APP_URL)
        ttk.Entry(r,textvariable=self.url,font=("Courier",10)).pack(side="left",fill="x",expand=True,padx=8)
        ttk.Button(r,text="Copy",command=self._copy).pack(side="left")
        ttk.Button(r,text="Open",command=self._dash).pack(side="left",padx=(6,0))
        lf=ttk.Frame(self.root,style="TFrame");lf.pack(fill="both",expand=True,padx=20,pady=(0,14))
        ttk.Label(lf,text="Server log",style="Sub.TLabel").pack(anchor="w",pady=(0,4))
        self.log=scrolledtext.ScrolledText(lf,height=12,wrap="word",bg="#050509",fg=C_TEXT,
            insertbackground=C_GOLD,font=("Courier",9),relief="flat",borderwidth=0)
        self.log.pack(fill="both",expand=True);self.log.configure(state="disabled")
        f=ttk.Frame(self.root,style="TFrame");f.pack(fill="x",side="bottom",padx=20,pady=(0,8))
        ttk.Label(f,text=f"v{APP_VER}  ·  Racksson · I Am The Source",style="Sub.TLabel").pack(side="left")
        ttk.Label(f,text=f"Host {HOST}:{PORT}",style="Sub.TLabel").pack(side="right")
        self.root.protocol("WM_DELETE_WINDOW",self._close)
    def _log(self,m):
        def do():
            self.log.configure(state="normal");self.log.insert("end",m+"\n")
            self.log.see("end");self.log.configure(state="disabled")
        try:self.root.after(0,do)
        except Exception:pass
    def _status(self,s,m):
        col={"starting":C_WARN,"ok":C_OK,"warn":C_WARN,"error":C_ERR,"stopped":C_DIM}.get(s,C_DIM)
        def do():
            self.dot.itemconfigure(self._did,fill=col)
            self.slabel.configure(text=m);self.sdetail.configure(text=s.upper())
        try:self.root.after(0,do)
        except Exception:pass
    def _autostart(self):
        self._log("[launcher] Starting…")
        threading.Thread(target=self.server.start,daemon=True).start()
    def _restart(self):
        if not messagebox.askyesno("Restart","Restart the Flask server?"):return
        def do():self.server.stop();time.sleep(.5);self.server.start()
        threading.Thread(target=do,daemon=True).start()
    def _stop(self):
        if not messagebox.askyesno("Stop","Shut down the server?"):return
        threading.Thread(target=self.server.stop,daemon=True).start()
    def _dash(self):self._open(DASH)
    def _open(self,url):
        try:webbrowser.open(url);self._log(f"[launcher] Opened {url}")
        except Exception as e:messagebox.showerror("Open failed",str(e))
    def _copy(self):
        try:self.root.clipboard_clear();self.root.clipboard_append(APP_URL)
        except Exception:pass
    def _folder(self,p):
        p.mkdir(parents=True,exist_ok=True)
        try:
            if sys.platform.startswith("darwin"):subprocess.Popen(["open",str(p)])
            elif os.name=="nt":os.startfile(str(p))
            else:subprocess.Popen(["xdg-open",str(p)])
        except Exception as e:messagebox.showerror("Failed",str(e))
    def _openfile(self,p):
        if not p.exists():messagebox.showinfo("Not found",f"{p} missing");return
        try:
            if sys.platform.startswith("darwin"):subprocess.Popen(["open",str(p)])
            elif os.name=="nt":os.startfile(str(p))
            else:subprocess.Popen(["xdg-open",str(p)])
        except Exception as e:messagebox.showerror("Failed",str(e))
    def _qr(self):
        try:
            s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.connect(("8.8.8.8",80))
            ip=s.getsockname()[0];s.close()
        except Exception:ip="127.0.0.1"
        url=f"http://{ip}:{PORT}"
        win=tk.Toplevel(self.root);win.title("LAN Access");win.configure(bg=C_BG)
        win.geometry("360x460")
        ttk.Label(win,text="📱  Access from Mobile",style="Gold.TLabel").pack(pady=(18,4))
        ttk.Label(win,text="Same Wi-Fi network",style="Sub.TLabel").pack()
        ttk.Label(win,text=url,font=("Courier",11)).pack(pady=(10,6))
        if QR:
            try:
                img=qrcode.make(url)
                from PIL import ImageTk
                photo=ImageTk.PhotoImage(img)
                l=tk.Label(win,image=photo,bg=C_BG);l.image=photo;l.pack(pady=12)
            except Exception:
                ttk.Label(win,text="(Install qrcode + pillow)",style="Sub.TLabel").pack(pady=20)
        else:ttk.Label(win,text="(Install qrcode + pillow)",style="Sub.TLabel").pack(pady=20)
        ttk.Button(win,text="Close",style="Gold.TButton",command=win.destroy).pack(pady=14)
    def _close(self):
        if self.server.running():
            if not messagebox.askyesno("Quit","Stop server and quit?"):return
            self.server.stop()
        self.root.destroy()

def main():
    if not TK:run_cli();return
    root=tk.Tk();OrriphaelLauncher(root);root.mainloop()

if __name__=="__main__":main()
