# Redraws logo-original.jpg with OpenAI's image model. Usage: OPENAI_API_KEY in env; python redraw_logo.py [model] [n]
import os,sys,json,base64,uuid,urllib.request,urllib.error
K=os.environ['OPENAI_API_KEY'].strip()
def call(url,data=None,ct=None):
    h={'Authorization':'Bearer '+K}
    if ct:h['Content-Type']=ct
    try: return json.load(urllib.request.urlopen(urllib.request.Request('https://api.openai.com/v1/'+url,data,h),timeout=400))
    except urllib.error.HTTPError as e: sys.exit(f'HTTP {e.code} {e.read().decode()[:600]}')
if len(sys.argv)<2:
    print(sorted(m['id'] for m in call('models')['data'] if 'image' in m['id']));sys.exit()
P='''Redraw this small blurry logo as a crisp, high-resolution, flat vector-style logo. Be faithful: this is a restoration, not a redesign.
Keep exactly: the sunflower/helios emblem with layered pointed petals (dark green outer, bright lime green, yellow, white centre); the dark green serif letter S in the centre with the small white castle-like W overlapping its lower half; the thick blue square bracket on the left and the thick green square bracket on the right, same flat colours and proportions; and the three centred lines of text below in the same bold humanist sans-serif: "SRI MITRA" in mid grey, "SPRING WOODS" in large near-black, "OWNERS ASSOCIATION" in near-black.
The source crops the top of the flower: complete the top petals symmetrically so the whole flower is visible. Flat solid colours, sharp edges, no gradients, no shadows, no texture, no extra elements. Plain pure white background with even margin around everything.'''
b=uuid.uuid4().hex;body=b''
for k,v in dict(model=sys.argv[1],prompt=P,size='1024x1024',quality='high',n=sys.argv[2]).items():
    body+=f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
body+=f'--{b}\r\nContent-Disposition: form-data; name="image[]"; filename="logo.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode()+open('logo-original.jpg','rb').read()+f'\r\n--{b}--\r\n'.encode()
r=call('images/edits',body,'multipart/form-data; boundary='+b)
for i,d in enumerate(r['data']):
    open(f'cand-{i+1}.png','wb').write(base64.b64decode(d['b64_json']));print('wrote',i+1)
