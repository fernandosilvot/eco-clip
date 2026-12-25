# Costo real de Lambda a partir de las líneas REPORT de CloudWatch (docs/medicion-render.md).
# Uso: python3 render/costo_lambda_cloudwatch.py <epoch_ms_desde>   (precio x86 us-east-1: 0,0000166667 USD por GB-s)
import subprocess,json,re,sys,os
env=dict(os.environ,PATH="/opt/homebrew/bin:"+os.environ["PATH"])
start=int(sys.argv[1]) if len(sys.argv)>1 else 0  # epoch ms
out=subprocess.run(["aws","logs","filter-log-events","--log-group-name","/aws/lambda/hyperframes-render","--region","us-east-1","--filter-pattern","REPORT","--start-time",str(start),"--output","json"],capture_output=True,text=True,env=env).stdout
ev=json.loads(out)["events"]
rows=[]
for e in ev:
    m=e["message"]
    g=lambda p:re.search(p,m)
    rows.append(dict(ts=e["timestamp"],dur=float(g(r"Duration: ([\d.]+) ms").group(1)),billed=int(g(r"Billed Duration: (\d+) ms").group(1)),mem=int(g(r"Memory Size: (\d+) MB").group(1)),mx=int(g(r"Max Memory Used: (\d+) MB").group(1)),init=float(g(r"Init Duration: ([\d.]+) ms").group(1)) if g(r"Init Duration") else 0))
gbs=sum(r["billed"]/1000*r["mem"]/1024 for r in rows)
price=0.0000166667  # USD por GB-s, x86, us-east-1
print(f"invocaciones={len(rows)} billed_total={sum(r['billed'] for r in rows)/1000:.1f}s GB-s={gbs:.1f} costo_lambda=${gbs*price:.4f}")
for r in sorted(rows,key=lambda r:r['ts']): print(f"  dur={r['dur']/1000:6.1f}s billed={r['billed']/1000:6.1f}s init={r['init']/1000:4.1f}s mem={r['mem']} max={r['mx']}")
