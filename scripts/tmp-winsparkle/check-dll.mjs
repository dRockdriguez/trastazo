// TEMPORAL (tarea 1.1 de actualizar-app-windows): se borra con el trabajo del workflow.
// Sirve un anuncio en 127.0.0.1 y comprueba que WinSparkle.dll entrega el instalador firmado
// y rechaza el mismo con un byte cambiado. No necesita la clave privada.
// Uso: node check-dll.mjs <probe.exe> <clave pública> <instalador> <cambiado> <firma>
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [probe, publicKey, signedPath, tamperedPath, signature] = process.argv.slice(2);
const installers = { signed: readFileSync(signedPath), tampered: readFileSync(tamperedPath) };
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const requests = [];

const server = createServer((request, response) => {
  requests.push(request.url);
  console.log(`  servidor: ${request.method} ${request.url}`);
  const [, name, file] = request.url.split('/');
  const installer = installers[name];
  if (installer && file === 'appcast.xml') {
    response.writeHead(200, { 'Content-Type': 'application/xml' });
    response.end(`<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <item>
      <title>9.9.9</title>
      <sparkle:version>9.9.9</sparkle:version>
      <enclosure url="http://127.0.0.1:${server.address().port}/${name}/Probe-Setup.exe"
                 sparkle:os="windows-x64" sparkle:edSignature="${signature}"
                 length="${installer.length}" type="application/octet-stream"/>
    </item>
  </channel>
</rss>`);
  } else if (installer && file === 'Probe-Setup.exe') {
    response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': installer.length });
    response.end(installer);
  } else {
    response.writeHead(404).end();
  }
});

const run = (name) =>
  new Promise((resolve, reject) => {
    const url = `http://127.0.0.1:${server.address().port}/${name}/appcast.xml`;
    // El programa se rinde solo a los 60 s; esto es por si ni siquiera llega a esperar.
    const child = spawn(probe, [url, publicKey], { timeout: 90000, killSignal: 'SIGKILL' });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      console.log(output.trimEnd());
      console.log(`  probe (${name}): salida ${code ?? signal}`);
      resolve({ code, output });
    });
  });

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const failures = [];

const signed = await run('signed');
const delivered = /^RESULT user_run_installer_callback (.+?)\r?$/m.exec(signed.output)?.[1];
if (signed.code !== 0 || !delivered) {
  failures.push('la DLL no ha entregado el archivo firmado a user_run_installer_callback');
} else if (sha256(readFileSync(delivered)) !== sha256(installers.signed)) {
  failures.push('el archivo entregado no es el firmado');
}

const tampered = await run('tampered');
// Sin la descarga, el error podría ser de red y no de la firma.
if (!requests.includes('/tampered/Probe-Setup.exe')) {
  failures.push('la DLL no ha llegado a descargar el archivo cambiado');
}
if (tampered.code !== 3 || tampered.output.includes('user_run_installer_callback')) {
  failures.push('la DLL no ha rechazado el archivo cambiado con error_callback');
}

server.closeAllConnections();
server.close();

if (failures.length) {
  for (const failure of failures) console.log(`::error::COMPROBACIÓN 3 FALLIDA: ${failure}`);
  process.exit(1);
}
console.log('COMPROBACIÓN 3 CORRECTA: la DLL entrega el archivo firmado y rechaza el cambiado');
