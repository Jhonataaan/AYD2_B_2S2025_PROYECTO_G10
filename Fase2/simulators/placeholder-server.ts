import { createServer } from 'node:http';

const name: string = process.env.SIMULATOR_NAME ?? 'External actor';
const port: number = Number(process.env.PORT ?? 3000);

createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: 'ok', simulator: name }));
    return;
  }

  response.writeHead(501, { 'content-type': 'application/problem+json' });
  response.end(
    JSON.stringify({
      title: 'Simulator contract not implemented',
      status: 501,
      detail: `${name} only exposes /health until its owning ticket is implemented.`,
    }),
  );
}).listen(port, '0.0.0.0', () => {
  console.log(`${name} placeholder listening on port ${port}`);
});
