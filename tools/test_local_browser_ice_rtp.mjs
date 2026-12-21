#!/usr/bin/env node
// Run: node tools/test_local_browser_ice_rtp.mjs (requires installed Playwright Chromium).
// Standalone WebRTC transport check; no app, STUN/TURN, signaling server, or real devices.
import assert from 'node:assert/strict';
import { networkInterfaces } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const localAddresses = new Set(Object.values(networkInterfaces()).flat().map(({ address }) => address));
const browser = await chromium.launch({ args: [
    '--proxy-server=http://127.0.0.1:1',
    '--disable-features=WebRtcHideLocalIpsWithMdns',
    '--autoplay-policy=no-user-gesture-required',
] });

async function makePeer(frequency) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    // Block web requests without emulating an offline network, which also stopped ICE here.
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    await page.evaluate(async frequency => {
        const pc = window.peer = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
        // Each peer generates its own audio tone and moving picture without mic/camera permissions.
        const audio = new AudioContext();
        const source = audio.createOscillator();
        const level = audio.createGain();
        const sink = audio.createMediaStreamDestination();
        source.frequency.value = frequency;
        level.gain.value = 0.1;
        source.connect(level).connect(sink);
        source.start();
        await audio.resume();

        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const paint = canvas.getContext('2d');
        let frame = 0;
        setInterval(() => {
            paint.fillStyle = `hsl(${frequency % 360} 50% 35%)`;
            paint.fillRect(0, 0, 160, 120);
            paint.fillStyle = 'white';
            paint.fillRect((frame++ * 5) % 140, 40, 20, 40);
        }, 1000 / 15);
        const media = new MediaStream([...sink.stream.getTracks(), ...canvas.captureStream(15).getTracks()]);
        for (const track of media.getTracks()) pc.addTrack(track, media);
    }, frequency);
    return page;
}

async function description(page, remote) {
    await page.evaluate(async remote => {
        if (remote) await peer.setRemoteDescription(remote);
        await peer.setLocalDescription(await (remote ? peer.createAnswer() : peer.createOffer()));
    }, remote);
    await page.waitForFunction(() => peer.iceGatheringState === 'complete', null, { timeout: 10000 });
    const local = await page.evaluate(() => peer.localDescription.toJSON());
    let candidates = 0;
    const sdp = local.sdp.split('\r\n').filter(line => {
        if (!line.startsWith('a=candidate:')) return true;
        const fields = line.split(/\s+/);
        const allowed = fields[2].toLowerCase() === 'udp' && fields[7] === 'host' && localAddresses.has(fields[4]);
        if (allowed) candidates++;
        return allowed;
    }).join('\r\n');
    assert.ok(candidates > 0, 'Chromium did not gather a numeric UDP host candidate on this machine');
    return { type: local.type, sdp };
}

function snapshot(page) {
    return page.evaluate(async () => {
        const stats = await peer.getStats();
        const rtp = [...stats.values()].filter(row => row.type === 'outbound-rtp' || row.type === 'inbound-rtp');
        const candidate = id => {
            const { candidateType, protocol, address, port } = stats.get(id);
            return { candidateType, protocol, address, port };
        };
        return {
            state: peer.connectionState,
            iceState: peer.iceConnectionState,
            pairs: [...stats.values()].filter(row => row.type === 'candidate-pair').map(row => ({
                state: row.state, requestsSent: row.requestsSent, responsesReceived: row.responsesReceived,
                local: candidate(row.localCandidateId), remote: candidate(row.remoteCandidateId),
            })),
            rtp: rtp.map(row => {
                const pair = stats.get(stats.get(row.transportId)?.selectedCandidatePairId);
                return {
                    id: row.id,
                    kind: row.kind,
                    direction: row.type,
                    packets: row.packetsSent ?? row.packetsReceived,
                    bytes: row.bytesSent ?? row.bytesReceived,
                    pair: pair && {
                        id: pair.id, state: pair.state, nominated: pair.nominated,
                        local: candidate(pair.localCandidateId), remote: candidate(pair.remoteCandidateId),
                    },
                };
            }),
        };
    });
}

const kinds = ['audio', 'video'];
const directions = ['outbound-rtp', 'inbound-rtp'];
const flow = (sample, kind, direction) => sample.rtp.find(row => row.kind === kind && row.direction === direction);
const ready = sample => sample.state === 'connected' && kinds.every(kind => directions.every(direction => {
    const row = flow(sample, kind, direction);
    return row?.packets > 0 && row?.bytes > 0 && row?.pair?.state === 'succeeded';
}));

try {
    const [a, b] = await Promise.all([makePeer(440), makePeer(660)]);
    const offer = await description(a);
    const answer = await description(b, offer);
    await a.evaluate(answer => peer.setRemoteDescription(answer), answer);
    const samples = () => Promise.all([snapshot(a), snapshot(b)]);
    const deadline = Date.now() + 15000;
    let start;
    do {
        start = await samples();
        if (start.every(ready)) break;
        await delay(200);
    } while (Date.now() < deadline);
    assert.ok(start.every(ready), `Timed out waiting for bidirectional audio/video RTP: ${JSON.stringify(start)}`);

    const measuredFrom = performance.now();
    await delay(2000);
    const end = await samples();
    const measurementMs = Math.round(performance.now() - measuredFrom);
    const peers = ['A', 'B'];
    const selected = end.map((sample, i) => {
        const pair = flow(sample, 'audio', 'outbound-rtp').pair;
        assert.ok(ready(sample) && pair?.nominated, `${peers[i]} lost its nominated pair`);
        for (const endpoint of [pair.local, pair.remote]) {
            assert.equal(endpoint.candidateType, 'host');
            assert.equal(endpoint.protocol, 'udp');
            assert.ok(localAddresses.has(endpoint.address), `Selected non-local address: ${endpoint.address}`);
        }
        for (const kind of kinds) for (const direction of directions) {
            assert.deepEqual(flow(start[i], kind, direction).pair, pair, 'All media must begin on the same ICE pair');
            assert.deepEqual(flow(sample, kind, direction).pair, pair, 'All media must remain on that ICE pair');
        }
        return pair;
    });
    assert.deepEqual(selected[0].local, selected[1].remote);
    assert.deepEqual(selected[0].remote, selected[1].local);

    const delta = (i, kind, direction) => {
        const first = flow(start[i], kind, direction);
        const last = flow(end[i], kind, direction);
        assert.equal(first.id, last.id, 'RTP counters must come from the same stream');
        const packets = last.packets - first.packets;
        const bytes = last.bytes - first.bytes;
        assert.ok(packets > 0 && bytes > 0, `${peers[i]} ${direction} ${kind}: no RTP counter growth`);
        return { packets, bytes };
    };
    const rtp = [0, 1].map(i => ({
        direction: `${peers[i]} → ${peers[1 - i]}`,
        ...Object.fromEntries(kinds.map(kind => [kind, {
            sent: delta(i, kind, 'outbound-rtp'), received: delta(1 - i, kind, 'inbound-rtp'),
        }])),
    }));
    console.log(JSON.stringify({ scenario: 'direct ICE', result: 'PASS', chromium: browser.version(),
        media: 'synthetic audio tones and animated canvas video', measurementMs,
        selectedPairs: { A: selected[0], B: selected[1] }, rtp }, null, 2));
} finally {
    await browser.close();
}
