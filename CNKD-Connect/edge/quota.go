// CNKD integration for github.com/xtls/xray-core/app/dispatcher v26.12.22.
// SPDX-License-Identifier: MPL-2.0
package dispatcher

import (
 "bytes"
 "encoding/json"
 "errors"
 "net/http"
 "os"
 "strings"
 "sync"
 "time"
 "github.com/xtls/xray-core/common"
 "github.com/xtls/xray-core/common/buf"
)

type quotaWriter struct {
 writer buf.Writer
 bucket *quotaBucket
}
type quotaBucket struct {
 mu sync.Mutex
 key string
 remaining int64
 until int64
 retry int64
}
type quotaResponse struct {
 Bytes int64 `json:"bytes"`
 Until int64 `json:"until"`
}
var bucketSet sync.Map
var quotaHTTP=&http.Client{Timeout: 4*time.Second, CheckRedirect:func(_ *http.Request, _ []*http.Request)error{return http.ErrUseLastResponse}}
var denied=errors.New("quota unavailable")

func guardWriter(key string,w buf.Writer) buf.Writer {
 if !strings.HasPrefix(key,"daily-") { return w }
 key=strings.TrimPrefix(key,"daily-")
 bucket,_:=bucketSet.LoadOrStore(key,&quotaBucket{key:key})
 return &quotaWriter{writer:w,bucket:bucket.(*quotaBucket)}
}
func requestGrant(key string,min int64) quotaResponse {
 var result quotaResponse
 data,err:=os.ReadFile("/etc/cnkd-edge/site.json")
 if err!=nil {return result}
 var site struct{ID int `json:"id"`; Token string `json:"token"`}
 if json.Unmarshal(data,&site)!=nil{return result}
 body,_:=json.Marshal(map[string]any{"id":site.ID,"key":key,"need":min})
 req,err:=http.NewRequest("POST","https://vpn.cnkd.fun/api/connect/allow",bytes.NewReader(body))
 if err!=nil{return result}
 req.Header.Set("X-CNKD-Edge",site.Token)
 req.Header.Set("Content-Type","application/json")
 resp,err:=quotaHTTP.Do(req)
 if err!=nil{return result}
 defer resp.Body.Close()
 if resp.StatusCode!=200||json.NewDecoder(resp.Body).Decode(&result)!=nil{return quotaResponse{}}
 return result
}
func (b *quotaBucket) consume(n int64,grant func(string,int64)quotaResponse)bool{
 b.mu.Lock();defer b.mu.Unlock()
 now:=time.Now().Unix()
 if now>=b.until {b.remaining=0}
 if n>b.remaining {
  if now<b.retry{return false}
  r:=grant(b.key,n-b.remaining)
  now=time.Now().Unix()
  if r.Until<=now||r.Bytes<=0||r.Bytes>16000000 {b.retry=now+1;return false}
  if b.until!=r.Until {b.remaining=0}
  b.until=r.Until
  b.remaining+=r.Bytes
 }
 if n>b.remaining{return false}
 b.remaining-=n
 return true
}
func(w *quotaWriter)WriteMultiBuffer(m buf.MultiBuffer)error{
 if n:=int64(m.Len());n>0&&!w.bucket.consume(n,requestGrant){
  buf.ReleaseMulti(m);return denied
 }
 return w.writer.WriteMultiBuffer(m)
}
func(w *quotaWriter)Close()error{return common.Close(w.writer)}
func(w *quotaWriter)Interrupt(){common.Interrupt(w.writer)}

