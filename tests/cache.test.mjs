import {test} from 'node:test';
import {execFileSync} from 'node:child_process';

test('shell URLs match the fingerprint of the current sources and editor runtimes',()=>{
  execFileSync(process.execPath,['scripts/version.mjs','--check']);
});

test('development server returns current HTML, CSS and JS even on conditional requests',()=>{
  // Drive the real HTTP handler through a file-like connection without a listener.
  execFileSync('python3',['-B','-c',`
from io import BytesIO
from scripts.serve import DevelopmentHandler, SITE
class Connection:
    def makefile(self,*args):
        return BytesIO(self.request)
    def sendall(self, data):
        self.response.write(data)
class Quiet(DevelopmentHandler):
    def log_message(self,*args):
        pass
for path in ['index.html','shell/workspace.css','shell/channel.js']:
    c=Connection()
    c.response=BytesIO()
    c.request=('GET /'+path+'?v=old HTTP/1.0\\r\\nIf-Modified-Since: Tue, 01 Jan 2099 00:00:00 GMT\\r\\n\\r\\n').encode()
    Quiet(c,('127.0.0.1',1),None)
    head,body=c.response.getvalue().split(b'\\r\\n\\r\\n',1)
    assert b'200 OK' in head and b'Cache-Control: no-store' in head
    assert body==(SITE/path).read_bytes()
`]);
});
