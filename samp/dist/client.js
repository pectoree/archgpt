import * as dgram from 'dgram';
import { lookup } from 'node:dns/promises';
import { SampProtocol } from './protocol.js';
export class SampClient {
    host;
    port;
    password;
    socket;
    constructor(host, port, password) {
        this.host = host;
        this.port = port;
        this.password = password;
        this.socket = dgram.createSocket('udp4');
    }
    async resolveHost() {
        const result = await lookup(this.host, { family: 4 });
        return result.address;
    }
    async sendPacket(type, payload) {
        const targetHost = await this.resolveHost();
        return new Promise((resolve, reject) => {
            let settled = false;
            const cleanup = () => {
                clearTimeout(timeout);
                this.socket.off('message', onMessage);
                this.socket.off('error', onError);
            };
            const finish = (error, message) => {
                if (settled)
                    return;
                settled = true;
                cleanup();
                if (error)
                    reject(error);
                else if (message)
                    resolve(message);
                else
                    reject(new Error('SAMP query returned an empty response.'));
            };
            const onMessage = (message, remote) => {
                if (remote.address !== targetHost || remote.port !== this.port)
                    return;
                finish(undefined, message);
            };
            const onError = (error) => finish(error);
            const timeout = setTimeout(() => {
                finish(new Error(`SAMP Query Timeout (${this.host}:${this.port}, type=${type})`));
            }, 7000);
            this.socket.on('message', onMessage);
            this.socket.once('error', onError);
            const packet = SampProtocol.buildPacket(targetHost, this.port, type, payload);
            this.socket.send(packet, this.port, targetHost, (error) => {
                if (error)
                    finish(error);
            });
        });
    }
    async getInfo() {
        const response = await this.sendPacket('i');
        return SampProtocol.parseResponse(response, 'i');
    }
    async getPlayers() {
        const response = await this.sendPacket('d');
        return SampProtocol.parseResponse(response, 'd');
    }
    async getRules() {
        const response = await this.sendPacket('r');
        return SampProtocol.parseResponse(response, 'r');
    }
    async executeRcon(command) {
        if (!this.password)
            throw new Error('RCON Password not provided');
        const targetHost = await this.resolveHost();
        return new Promise((resolve, reject) => {
            const packet = SampProtocol.buildRconPacket(targetHost, this.port, this.password, command);
            const responses = [];
            const onMessage = (message, remote) => {
                if (remote.address !== targetHost || remote.port !== this.port)
                    return;
                const text = SampProtocol.parseResponse(message, 'x');
                if (text && text.length > 0)
                    responses.push(text);
            };
            this.socket.on('message', onMessage);
            this.socket.send(packet, this.port, targetHost, (error) => {
                if (error) {
                    this.socket.off('message', onMessage);
                    reject(error);
                    return;
                }
                setTimeout(() => {
                    this.socket.off('message', onMessage);
                    resolve(responses);
                }, 500);
            });
        });
    }
    close() {
        this.socket.close();
    }
}
