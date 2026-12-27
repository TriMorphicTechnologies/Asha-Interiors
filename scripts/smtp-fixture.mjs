// Local SMTP only. No Google account, external network or real mail delivery is used.
import { createServer } from 'node:net';
import { once } from 'node:events';
import nodemailer from 'nodemailer';
import { createGmail } from './gmail.mjs';
import assert from 'node:assert/strict';

export async function localMail() {
  const messages=[], connections=[];
  const server=createServer(socket=>{
    let buffer='', data=false, recipients=[];
    socket.setEncoding('utf8');
    socket.setTimeout(4000,()=>socket.destroy());
    socket.on('error',()=>socket.destroy());
    function send(line){socket.write(line+'\r\n')}
    send('220 localhost test');
    socket.on('data',chunk=>{
      buffer+=chunk;
      for(;;){
        if(data){
          const end=buffer.indexOf('\r\n.\r\n');
          if(end<0)return;
          messages.push({recipients,body:buffer.slice(0,end)});
          buffer=buffer.slice(end+5);data=false;recipients=[];
          send('250 2.0.0 accepted');
          continue;
        }
        const end=buffer.indexOf('\r\n');
        if(end<0)return;
        const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
        if(/^EHLO /.test(line))send('250-localhost\r\n250 AUTH PLAIN');
        else if(/^AUTH PLAIN /.test(line))send('235 2.7.0 test only');
        else if(/^MAIL FROM:/.test(line))send('250 OK');
        else if(/^RCPT TO:/.test(line)){recipients.push(line.slice(8));send('250 OK')}
        else if(line==='DATA'){data=true;send('354 mail data')}
        else if(line==='QUIT'){socket.end('221 done\r\n');return}
        else send('500 unsupported');
      }
    });
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  server.unref();
  const gmail=createGmail(opts=>{
    connections.push([opts.host,opts.port,opts.secure,opts.tls.rejectUnauthorized,opts.auth.pass.length]);
    assert.equal(opts.auth.pass,'abcdefghijklmnop');
    // This test double changes the destination to a local in-process stub.
    return nodemailer.createTransport({host:'127.0.0.1',port:server.address().port,secure:false,
      auth:{user:'test@example.org',pass:'abcdefghijklmnop'},authMethod:'PLAIN',ignoreTLS:true,socketTimeout:3000});
  });
  return {messages,connections,gmail,close:()=>server.close()};
}
