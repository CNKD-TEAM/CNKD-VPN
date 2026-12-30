package fun.cnkd.qingyang;
import java.io.*;
import java.util.*;
public final class AndroidReuse {
 public static void main(String[] args)throws Exception{
  try(RandomAccessFile old=new RandomAccessFile(args[0],"r")){
   Map<String,Long> base=new HashMap<>();Transfer.locate(old,base);
   for(int i=1;i<args.length;i++)try(RandomAccessFile next=new RandomAccessFile(args[i],"r")){
    Map<String,Long> map=new HashMap<>();Transfer.locate(next,map);
    int count=0,total=0;
    try(java.util.zip.ZipFile zip=new java.util.zip.ZipFile(args[i])){
     for(String name:map.keySet())if(name.endsWith("/libgojni.so")){
      old.seek(base.get(name));next.seek(map.get(name));
      long size=zip.getEntry(name).getCompressedSize();
      while(size>0){
       int length=(int)Math.min(2*1024*1024,size);
       byte[] a=new byte[length],b=new byte[length];
       old.readFully(a);next.readFully(b);
       if(!Transfer.hash(a).equals(Transfer.hash(b)))throw new IOException(name);
       size-=length;total+=length;
      }
      count++;
     }
    }
    if(count!=(args[i].endsWith("universal.apk")?4:1))throw new IOException("ABI mismatch");
    System.out.println("PASS "+new File(args[i]).getName()+" reuses "+total+" verified compressed bytes");
   }
  }
 }
}
