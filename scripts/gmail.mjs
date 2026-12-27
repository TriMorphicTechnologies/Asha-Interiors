import nodemailer from 'nodemailer';

const htmlEscape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

function compose({ from, recipient, quote, link }) {
  const test = !quote;
  const reference = quote?.id.slice(0,8).toUpperCase();
  const title = test ? 'Test email' : 'New quotation request';
  const subject = test ? 'Asha Interiors | Gmail test' : 'Asha Interiors | Quotation #'+reference;
  const summary = test ? 'Your Gmail connection can send quotation alerts to this address. No customer details are included.'
    : 'Request #'+reference+' is saved in your studio dashboard.';
  const fields = quote?.fields || [];
  const text = ['Asha Interiors',title,summary,'', ...fields.map(([label,value])=>label+' — '+value),
    '', test ? 'Notification settings' : 'Open quotations',link].join('\n');
  const rows = fields.map(([label,value])=>`<tr>
    <th align="left" valign="top" style="width:30%;padding:12px 8px 12px 0;border-bottom:1px solid #e2dfd3;font-weight:400;color:#6c685d">${htmlEscape(label)}</th>
    <td style="padding:12px 0;border-bottom:1px solid #e2dfd3;word-break:break-word;overflow-wrap:anywhere">${htmlEscape(value).replace(/\r?\n/g,'<br>')}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><body style="background:#f4f2ea;margin:0;padding:22px 10px">
  <div style="margin:0 auto;max-width:560px;background:#fffefa;border:1px solid #e4e1d7;border-radius:10px;overflow:hidden;color:#292d26;font:15px/1.55 Arial,sans-serif">
    <div style="background:#2e3d33;padding:20px 24px;color:#fff;font:28px Georgia,serif">Asha <span style="font:11px Arial,sans-serif;letter-spacing:3px">INTERIORS</span></div>
    <div style="padding:24px"><h1 style="margin:0 0 10px;font:29px Georgia,serif">${title}</h1>
    <p style="color:#696354;margin:0 0 14px">${htmlEscape(summary)}</p>
    ${rows ? '<table role="presentation" style="border-collapse:collapse;width:100%;table-layout:fixed;font:15px/1.45 Arial,sans-serif">'+rows+'</table>' : ''}
    <a href="${htmlEscape(link)}" style="display:inline-block;background:#2e3d33;margin:22px 0 0;padding:12px 18px;border-radius:5px;color:#fff;text-decoration:none">${test?'Notification settings':'Open quotations'}</a>
    </div></div></body></html>`;
  // Structured addresses keep the customer in Reply-To only. The recipient comes from owner settings.
  const message = {
    from:{name:'Asha Interiors',address:from},to:{address:recipient,name:''},
    envelope:{from,to:[recipient]},subject,text,html,
    disableFileAccess:true,disableUrlAccess:true
  };
  if(quote) {
    message.replyTo={address:quote.email,name:''};
    message.messageId='<quotation-'+quote.id+'@'+from.split('@')[1]+'>';
  }
  return message;
}

function reportFailure(error) {
  if(error.code==='EAUTH'||error.responseCode===535)
    return {status:'Failed',message:'Gmail rejected the sign-in. Check the sender address and create a new Google App Password.'};
  if(error.code==='EDNS')return {status:'Failed',message:'This server could not resolve smtp.gmail.com. Check the server network and DNS settings.'};
  if(['ETIMEDOUT','ECONNECTION','ESOCKET','ECONNREFUSED','ETLS'].includes(error.code))
    return {status:'Unconfirmed',message:'Could not confirm the SMTP connection. Check network access to smtp.gmail.com on port 465.'};
  if(error.responseCode>=400 || error.code==='EENVELOPE')
    return {status:'Failed',message:'Gmail declined the request. Check the addresses and your sending limits.'};
  return {status:'Unconfirmed',message:'Gmail did not confirm the request. Check the inbox before trying again.'};
}

// Only the server constructs the transport. The test suite injects a loopback SMTP server.
export function createGmail(makeTransport = opts=>nodemailer.createTransport(opts)) {
  return async function gmail(input) {
    let transport;
    try {
      transport = makeTransport({
        host:'smtp.gmail.com',port:465,secure:true,
        tls:{minVersion:'TLSv1.2',rejectUnauthorized:true,servername:'smtp.gmail.com'},
        auth:{user:input.from,pass:input.password},
        disableFileAccess:true,disableUrlAccess:true,
        connectionTimeout:12000,greetingTimeout:10000,socketTimeout:20000,
        logger:false,debug:false
      });
      if(input.verify) {
        await transport.verify();
        return {status:'Verified'};
      }
      const info=await transport.sendMail(compose(input));
      if(info.accepted?.length===1 && !info.rejected?.length) return {status:'Accepted'};
      return {status:'Unconfirmed',message:'Gmail did not confirm the recipient. Check the inbox before retrying.'};
    } catch(error) {
      // Never send provider errors, the SMTP conversation or credentials to the client.
      return reportFailure(error);
    } finally {
      transport?.close?.();
    }
  };
}
