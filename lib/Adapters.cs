using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class GraphicsAdapters {
    [DllImport("dxgi.dll")]
    static extern int CreateDXGIFactory1(ref Guid iid, out IntPtr factory);
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Description {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string Name;
        public uint Vendor, Device, Subsystem, Revision;
        public UIntPtr Dedicated, SystemMemory, Shared;
        public long Luid;
        public uint Flags;
    }
    delegate int Enumerate(IntPtr factory, uint index, out IntPtr adapter);
    delegate int Describe(IntPtr adapter, out Description desc);
    static Delegate Method(IntPtr obj, int slot, Type type) {
        return Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(obj),slot * IntPtr.Size),type);
    }
    public static void Main() {
        Console.OutputEncoding = new System.Text.UTF8Encoding(false);
        Console.WriteLine(new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(List()));
    }
    public static IEnumerable<object> List() {
        var iid=new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
        IntPtr factory;
        Marshal.ThrowExceptionForHR(CreateDXGIFactory1(ref iid,out factory));
        try {
            var next=(Enumerate)Method(factory,12,typeof(Enumerate)); // IDXGIFactory1.EnumAdapters1
            IntPtr adapter;
            for(uint i=0; next(factory,i,out adapter)==0; i++) {
                try {
                    Description d;
                    var describe=(Describe)Method(adapter,10,typeof(Describe)); // IDXGIAdapter1.GetDesc1
                    if(describe(adapter,out d)==0 && (d.Flags & 2)==0)
                        yield return new {index=i,name=d.Name,total=d.Dedicated.ToUInt64()/1048576};
                } finally { Marshal.Release(adapter); }
            }
        } finally { Marshal.Release(factory); }
    }
}
