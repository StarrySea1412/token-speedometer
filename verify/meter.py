# -*- coding: utf-8 -*-
"""token/s 实测仪：流式计量 TTFT / TPOT / chunk vs token。
口径：t0 = TCP 请求发出；ttft_* = 到首个对应事件的毫秒；
decode tok/s 用 usage.completion_tokens（含 reasoning）除以 (t_last - t_first_content)。
"""
import json, time, ssl, statistics
import urllib.request

DB = r'D:\project\ai-image-studio\data\db.json'
OUT = r'D:\project\token-speedometer\verify\meter-result.json'
TL = r'D:\project\token-speedometer\verify\timelines'

db = json.load(open(DB, encoding='utf-8'))
prov = next(p for p in db['providers'] if p.get('name') == 'kuaipao' and p.get('apiKey'))
BASE, KEY, MODEL = 'https://kuaipao.ai/v1', prov['apiKey'].strip(), prov['promptModel']

FILLER = open(r'D:\project\agent-borrowed-states\vol22.txt', encoding='utf-8').read()[:12000]

def run(label, messages, max_tokens=900, timeline=False):
    body = json.dumps({'model': MODEL, 'messages': messages, 'max_tokens': max_tokens,
                       'stream': True, 'stream_options': {'include_usage': True}}).encode()
    req = urllib.request.Request(BASE + '/chat/completions', data=body, headers={
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + KEY,
        'User-Agent': 'tokspeed-lab/0.1', 'Accept': 'text/event-stream'})
    t0 = time.perf_counter()
    rec = {'label': label, 'chunks': [], 'headers_ms': None, 'usage': None, 'finish': None}
    first = {'chunk': None, 'reasoning': None, 'text': None}
    last_content_t = None
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            rec['headers_ms'] = round((time.perf_counter() - t0) * 1000)
            buf = b''
            while True:
                line = r.readline()
                if not line:
                    break
                line = line.strip()
                if not line.startswith(b'data:'):
                    continue
                payload = line[5:].strip()
                if payload == b'[DONE]':
                    break
                now_ms = round((time.perf_counter() - t0) * 1000)
                try:
                    ev = json.loads(payload.decode('utf-8'))
                except Exception:
                    continue
                if first['chunk'] is None:
                    first['chunk'] = now_ms
                ch = (ev.get('choices') or [{}])[0]
                delta = ch.get('delta') or {}
                rd, td = delta.get('reasoning_content'), delta.get('content')
                if rd:
                    if first['reasoning'] is None: first['reasoning'] = now_ms
                    last_content_t = now_ms
                    if timeline: rec['chunks'].append([now_ms, 'r', len(rd)])
                if td:
                    if first['text'] is None: first['text'] = now_ms
                    last_content_t = now_ms
                    if timeline: rec['chunks'].append([now_ms, 't', len(td)])
                if ch.get('finish_reason'):
                    rec['finish'] = ch['finish_reason']
                if ev.get('usage'):
                    rec['usage'] = ev['usage']
    except Exception as e:
        rec['error'] = f'{type(e).__name__}: {str(e)[:120]}'
    rec['first_ms'] = first
    rec['t_end_ms'] = now_ms if 'now_ms' in dir() else None
    u = rec.get('usage') or {}
    ct = u.get('completion_tokens')
    if ct and last_content_t and first['text'] is not None:
        base_t = first['reasoning'] if first['reasoning'] is not None else first['text']
        decode_ms = last_content_t - base_t
        rec['calc'] = {
            'decode_tok_s': round(ct / (decode_ms / 1000), 1) if decode_ms > 0 else None,
            'agg_tok_s': round(ct / (rec['t_end_ms'] / 1000), 1),
            'chunk_count': len(rec['chunks']),
            'ttft_first_chunk_ms': first['chunk'],
            'ttft_reasoning_ms': first['reasoning'],
            'ttft_text_ms': first['text'],
        }
    return rec

COUNT_MSG = [{'role': 'user', 'content': '从 1 数到 300，用顿号分隔，一行输出完，不要任何解释、不要思考过程，直接输出数字。'}]
BIG_MSG = [{'role': 'user', 'content': '下面是一段资料，忽略其内容，不要总结、不要引用。资料开始：\n' + FILLER + '\n资料结束。请从 1 数到 300，用顿号分隔，一行输出完，不要任何解释。'}]
CHAR_MSGS = [
    ('zh', '窗口里的雨停了，街角修车铺的老周把最后一颗螺栓拧紧，抬头看了看天色，慢悠悠地把工具一件件收进铁皮柜。'),
    ('en', 'The rain outside the window had stopped, and Old Zhou at the corner repair shop tightened the last bolt, looked up at the sky, and slowly packed his tools into the tin cabinet.'),
    ('code', 'def meter(chunks):\n    ttft = chunks[0][0]\n    last = chunks[-1][0]\n    n = sum(1 for c in chunks if c[1] == "t")\n    return {"ttft": ttft, "tpot": (last - ttft) / max(1, n - 1)}\n'),
]

results = []
for i in range(4):
    results.append(run(f'count-{i+1}', COUNT_MSG, timeline=(i == 0)))
for i in range(2):
    results.append(run(f'bigctx-{i+1}', BIG_MSG, timeline=True))
charres = {}
for kind, text in CHAR_MSGS:
    r = run(f'chars-{kind}', [{'role': 'user', 'content': text + '\n\n不要回应，只回复：好'}], max_tokens=8)
    u = r.get('usage') or {}
    charres[kind] = {'chars': len(text), 'prompt_tokens': u.get('prompt_tokens'), 'ratio': round(len(text)/u['prompt_tokens'], 2) if u.get('prompt_tokens') else None}
json.dump({'results': results, 'chars': charres, 'model': MODEL, 'ts': time.strftime('%Y-%m-%d %H:%M:%S')},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump([r for r in results if r.get('chunks')], open(TL + '.json', 'w', encoding='utf-8'), ensure_ascii=False)
for r in results:
    c = r.get('calc') or {}
    print(f"{r['label']:10s} ttft(chunk/r/th)={c.get('ttft_first_chunk_ms')}/{c.get('ttft_reasoning_ms')}/{c.get('ttft_text_ms')}ms "
          f"chunks={c.get('chunk_count')} usage_ct={(r.get('usage') or {}).get('completion_tokens')} "
          f"dec={c.get('decode_tok_s')}t/s agg={c.get('agg_tok_s')}t/s rt={(r.get('usage') or {}).get('completion_tokens_details',{}).get('reasoning_tokens') if isinstance((r.get('usage') or {}).get('completion_tokens_details'),dict) else '-'} {r.get('error','')[:50]}")
print('chars:', json.dumps(charres, ensure_ascii=False))
