package dispatcher
import ("testing";"time";"sync";"sync/atomic")
func TestQYBound(t *testing.T){
 var reserved,delivered atomic.Int64
 grant:=func(key string,n int64)quotaResponse{
  for {
   old:=reserved.Load();avail:=int64(50000000)-old
   if avail>16000000 {avail=16000000}
   if reserved.CompareAndSwap(old,old+avail){
    return quotaResponse{Bytes:avail,Until:time.Now().Unix()+3600}
   }
  }
 }
 b:=[2]*quotaBucket{{key:"HK"},{key:"KR"}}
 var wg sync.WaitGroup
 for i:=0;i<24;i++{
  wg.Add(1)
  go func(i int){defer wg.Done();for b[i%2].consume(10000,grant){delivered.Add(10000)}}(i)
 }
 wg.Wait()
 if delivered.Load()!=50000000{t.Fatal(delivered.Load())}
 b0:=quotaBucket{remaining:20000,until:time.Now().Unix()-1}
 if b0.consume(10000,grant){t.Fatal("Expired grants must never transfer")}
}

