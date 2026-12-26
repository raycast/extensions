using System;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class USBEjector
{
    [StructLayout(LayoutKind.Sequential)]
    struct Key
    {
        public Guid Format;
        public uint Id;
    }

    const string Device = "A45C254E-DF1C-4EFD-8020-67D146A850E0";
    const string Relations = "4340A6C5-93FA-4706-972C-7B648008A5A7";

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern uint CM_Locate_DevNodeW(out uint node, string id, uint flags);

    [DllImport("cfgmgr32.dll", ExactSpelling = true)]
    static extern uint CM_Get_DevNode_PropertyW(uint node, ref Key key, out uint type,
        [Out] byte[] data, ref uint length, uint flags);

    [DllImport("cfgmgr32.dll", ExactSpelling = true)]
    static extern uint CM_Get_DevNode_Status(out uint status, out uint problem, uint node, uint flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern uint CM_Request_Device_EjectW(uint node, out int veto, StringBuilder name, uint length, uint flags);

    static uint Locate(string id)
    {
        uint node;
        if (String.IsNullOrWhiteSpace(id) || CM_Locate_DevNodeW(out node, id, 0) != 0)
            throw new InvalidOperationException("Device unavailable.");
        return node;
    }

    public static bool Started(string id)
    {
        uint status, problem;
        if (CM_Get_DevNode_Status(out status, out problem, Locate(id), 0) != 0)
            throw new InvalidOperationException("Device status unavailable.");
        return (status & 8) != 0;
    }

    static byte[] Read(uint node, string format, uint id, uint expected, bool optional = false)
    {
        Key key = new Key { Format = new Guid(format), Id = id };
        byte[] data = new byte[8192];
        uint length = (uint)data.Length, type;
        uint result = CM_Get_DevNode_PropertyW(node, ref key, out type, data, ref length, 0);
        if (optional && result == 0x25) return new byte[0];
        if (result != 0 || type != expected || length == 0)
            throw new InvalidOperationException("PnP property unavailable.");
        Array.Resize(ref data, (int)length);
        return data;
    }

    static string Text(uint node, string format, uint id, bool optional = false)
    {
        return Encoding.Unicode.GetString(Read(node, format, id, 18, optional)).TrimEnd((char)0);
    }

    static string[] Related(uint node, uint id)
    {
        return Encoding.Unicode.GetString(Read(node, Relations, id, 0x2012, true))
            .Split(new char[] { (char)0 }, StringSplitOptions.RemoveEmptyEntries);
    }

    public static string Parent(string id) { return Text(Locate(id), Relations, 8); }

    public static string LastChange(string id, bool arrival)
    {
        byte[] value = Read(Locate(id), "83DA6326-97A6-4088-9453-A1923F573B29", arrival ? 102u : 103u, 16, true);
        return value.Length == 0 ? null : DateTime.FromFileTimeUtc(BitConverter.ToInt64(value, 0)).ToString("o");
    }

    static bool External(uint node)
    {
        return Read(node, "8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C", 4, 17)[0] == 0;
    }

    static bool Removable(uint node)
    {
        return (BitConverter.ToUInt32(Read(node, Device, 17, 7), 0) & 4) != 0;
    }

    public sealed class StorageNode
    {
        public string ParentId, Service, ClassName, Description, Product;
        public bool External, Removable, OtherRelations;
        public string[] Children;
    }

    public static StorageNode Inspect(string id)
    {
        uint disk = Locate(id);
        string parentId = Text(disk, Relations, 8);
        uint parent = Locate(parentId);
        string service = Text(parent, Device, 6, true);
        string className = Text(parent, Device, 9, true);
        return new StorageNode {
            ParentId = parentId,
            Service = service,
            ClassName = className,
            Description = Text(parent, Device, 2),
            Product = Text(parent, "540B947E-8B40-45BC-A8A2-6A0B894CBDA2", 4, true),
            External = External(parent),
            Removable = Removable(parent),
            Children = Related(parent, 9),
            OtherRelations = Related(parent, 4).Length > 0 || Related(parent, 5).Length > 0 ||
                Related(disk, 4).Length > 0 || Array.Exists(Related(disk, 5),
                    value => !value.StartsWith(@"STORAGE\Volume\", StringComparison.OrdinalIgnoreCase))
        };
    }

    public static uint Request(string id, out int veto)
    {
        uint node = Locate(id);
        uint code = CM_Request_Device_EjectW(node, out veto, new StringBuilder(260), 260, 0);
        if (code != 0x17) veto = -1;
        return code;
    }

    const uint GetDeviceNumber = 0x2D1080;
    const uint LockVolume = 0x90018;
    const uint EjectMedia = 0x2D4808;
    const uint CheckVerify = 0x2D0800;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security,
        uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle handle, uint code, IntPtr input, uint size,
        [Out] byte[] data, uint length, out uint returned, IntPtr overlapped);

    public static int EjectCard(string volume, uint diskNumber)
    {
        using (SafeFileHandle handle = CreateFile(volume, 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
        {
            if (handle.IsInvalid) return Marshal.GetLastWin32Error();
            byte[] data = new byte[12];
            uint returned;
            if (!DeviceIoControl(handle, GetDeviceNumber, IntPtr.Zero, 0, data, 12, out returned, IntPtr.Zero))
                return Marshal.GetLastWin32Error();
            if (returned != 12 || BitConverter.ToUInt32(data, 0) != 7 || BitConverter.ToUInt32(data, 4) != diskNumber)
                throw new InvalidOperationException("Card mapping changed.");
            if (!DeviceIoControl(handle, LockVolume, IntPtr.Zero, 0, null, 0, out returned, IntPtr.Zero))
                return Marshal.GetLastWin32Error();
            if (!DeviceIoControl(handle, EjectMedia, IntPtr.Zero, 0, null, 0, out returned, IntPtr.Zero))
                return Marshal.GetLastWin32Error();
            return 0;
        }
    }

    public static bool NoMedia(uint diskNumber)
    {
        using (SafeFileHandle handle = CreateFile(@"\\.\PhysicalDrive" + diskNumber, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
        {
            if (handle.IsInvalid) return false;
            uint returned;
            if (DeviceIoControl(handle, CheckVerify, IntPtr.Zero, 0, null, 0, out returned, IntPtr.Zero)) return false;
            return Marshal.GetLastWin32Error() == 1112;
        }
    }
}
