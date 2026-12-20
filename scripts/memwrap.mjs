import v8 from 'node:v8'; import fs from 'node:fs';
let peak=0; setInterval(()=>{const h=process.memoryUsage(); peak=Math.max(peak,h.heapUsed); fs.writeFileSync(process.env.MEMLOG, `heap ${(h.heapUsed/1e6)|0}MB peak ${(peak/1e6)|0}MB rss ${(h.rss/1e6)|0}MB limit ${(v8.getHeapStatistics().heap_size_limit/1e6)|0}MB\n`)},200);
await import(process.env.TARGET);
