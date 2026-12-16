import { lookup } from 'dns/promises';
import { BlockList } from 'net';

// Reti private, locali o riservate: il server non deve leggerle per conto di un utente.
const privateNetworks = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
]) {
  privateNetworks.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 127], // :: e ::1
  ['fc00::', 7],
  ['fe80::', 10],
]) {
  privateNetworks.addSubnet(network, prefix, 'ipv6');
}

// True se il sito esiste (il nome ha un indirizzo) e sta su Internet, non in una rete privata.
export async function isPublicSite(url) {
  const hostname = new URL(url).hostname.replace(/^\[|\]$/g, '');
  try {
    const addresses = await lookup(hostname, { all: true });
    return addresses.every(({ address, family }) => !privateNetworks.check(address, `ipv${family}`));
  } catch {
    return false;
  }
}
