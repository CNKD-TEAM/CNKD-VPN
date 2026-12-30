"""Read-only operator reports. Mutations go through the audited admin portal."""
import argparse,sqlite3
from datetime import datetime, timezone, timedelta
from contextlib import closing
import server

TZ=timezone(timedelta(hours=8))
def stamp(ts):
    return datetime.fromtimestamp(ts,TZ).strftime("%Y-%m-%d %H:%M") if ts else "-"

def main(argv=None):
    parser=argparse.ArgumentParser(description="青阳只读报告。会员、套餐及设备管理请使用运营后台。")
    parser.add_argument("action",choices=["list","history"])
    action=parser.parse_args(argv).action
    uri=(server.ROOT/"members.sqlite3").resolve().as_uri()+"?mode=ro"
    with closing(sqlite3.connect(uri,uri=True)) as con:
        con.row_factory=sqlite3.Row
        ts=server.now()
        if action=="list":
            rows=con.execute("""SELECT substr(m.subject,1,20) AS account,m.expires,m.revision,
                a.subject IS NOT NULL AND m.source<>'' AS assigned,b.suspended,
                (SELECT count(*) FROM device_leases l WHERE l.subject=m.subject AND l.deadline>?) AS online
                FROM membership m LEFT JOIN controls b USING(subject) LEFT JOIN managed_access a USING(subject)
                ORDER BY m.joined""",(ts,)).fetchall()
            print(f"已加入 {len(rows)}/10   时区 UTC+8")
            print("会员标识              设备授权   到期时间          配置版本  在线设备")
            for r in rows:
                state=("已授权" if r["assigned"] else "待配") if r["expires"]>ts else ("失效" if r["expires"] else "待开")
                if r["suspended"]:state="暂停"
                until="长期" if r["expires"]==server.fleet.FOREVER else stamp(r["expires"])
                print(r["account"],state,until.ljust(17),r["revision"],r["online"])
            return
        if action=="history":
            print("最近 100 次管理操作   时间 UTC+8 / 会员标识 / 操作 / 核款摘要前缀 / 实收元 / 天数 / 到期")
            for r in con.execute("SELECT * FROM ops ORDER BY id DESC LIMIT 100"):
                print(r["id"],stamp(r["ts"]),r["member"] or "-",r["operation"],(r["reference"] or "-")[:12],
                      "-" if r["cents"] is None else f"{r['cents']/100:.2f}",r["days"] or "-",stamp(r["expiry"]))
            return

if __name__=="__main__":main()
