// A mail server for the browser tests. It keeps what it receives and hands it over as JSON on port 2527.
import http from 'node:http';
import { simpleParser } from 'mailparser';
import { SMTPServer } from 'smtp-server';

let box = [];
new SMTPServer({ authOptional: true, allowInsecureAuth: true, disabledCommands: ['STARTTLS'], onAuth: (_a, _s, cb) => cb(null, { user: 'x' }),
  onData: (stream, _s, cb) => { simpleParser(stream).then(m => { box.push({ to: m.to.text, from: m.from.text, replyTo: m.replyTo?.text, subject: m.subject, text: m.text, html: m.html, files: m.attachments.map(a => ({ name: a.filename, size: a.size })) }); cb(); }); } }).listen(2526, 'localhost');
http.createServer((req, res) => { if (req.method === 'DELETE') box = []; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(box)); }).listen(2527, 'localhost');
