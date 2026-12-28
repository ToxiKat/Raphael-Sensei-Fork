// Process-local guard, not a system firewall. No ports, local web server, model hub or hosted inference.
import {syncBuiltinESMExports} from 'node:module';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import dgram from 'node:dgram';
const offline=()=>{throw Error('Network access disabled during translation. Run Setup separately for downloads.');};
net.Socket.prototype.connect=offline;net.Server.prototype.listen=offline;
http.request=http.get=https.request=https.get=dgram.createSocket=offline;
globalThis.fetch=offline;syncBuiltinESMExports();
