/*
 * Copyright 2026 Google LLC
 *
 * SPDX-License-Identifier: Unicode-3.0
 * Licensed under the Unicode License v3 (see LICENSE at the repository root
 * or https://www.unicode.org/license.txt).
 *
 * ----------------------------------------------------------------------
 *
 * Embedded Unicode Character Database tables (`UCD_SCRIPT_BLOBS`,
 * `UCD_GC_BLOBS`, `UCD_JT_BLOBS`) are derived from Unicode 17.0.0 UCD
 * (`Scripts.txt`, `DerivedGeneralCategory.txt`, `DerivedJoiningType.txt`,
 * `PropertyValueAliases.txt`) under the Unicode License v3:
 *
 * UNICODE LICENSE V3
 *
 * Copyright © 1991-2026 Unicode, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a
 * copy of data files and any associated documentation (the "Data Files") or
 * software and any associated documentation (the "Software") to deal in the
 * Data Files or Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, and/or sell
 * copies of the Data Files or Software, and to permit persons to whom the
 * Data Files or Software are furnished to do so, provided that either (a)
 * this copyright and permission notice appear with all copies of the Data
 * Files or Software, or (b) this copyright and permission notice appear in
 * associated Documentation.
 *
 * THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
 * KIND, EXPRESS OR IMPLIED.
 */

/*
 * data/ucd_props.js: Unicode 17.0.0 UCD property tables (`sc`, `gc`, `jt`)
 * extracted from UCD Scripts.txt, DerivedGeneralCategory.txt, and
 * DerivedJoiningType.txt (base36 gap:length-1 interval encoding over scalars).
 */

const UCD_PROPS_VERSION = '17.0';

// U+0000..U+10FFFF Scripts excluding implicit `Zzzz` (Unknown).
const UCD_SCRIPT_BLOBS = Object.freeze({
  Adlm: '2olc:23,4:9,4:1',
  Aghb: '1flc:1f,b',
  Ahom: '1j40:q,2:e,4:m',
  Arab: '16o:4,1:5,1:d,1:2,1:v,1:9,b:p,1:2z,1:x,28:1b,6o:x,5:22,1:s,1bv4:dp,' +
      '2:3z,w:f,34:4,1:3q,31f:u,1v:5,8:8,x:5,181s:3,1:q,1:1,1,2,1:9,1:3,1,1,' +
      '6,4,1,1,1:2,1:1,1,2,1,1,1,1,1:1,1,2:3,1:6,1:3,1:3,1,1:9,1:g,5:2,1:4,' +
      '1:g,1g:1',
  Armi: '1g74:l,1:8',
  Armn: '10x:11,2:1d,2:2,1chv:4',
  Avst: '1gqo:1h,3:6',
  Bali: '5c0:24,1:1d',
  Bamu: 'www:2f,124o:fs',
  Bass: '1zo0:t,2:5',
  Batk: '5hc:1f,8:3',
  Beng: '1vk:3,1:7,2:1,2:l,1:6,1,3:3,2:8,2:1,2:3,8,4:1,1:4,2:o',
  Berf: '20f4:o,2:o',
  Bhks: '1k3k:8,1:18,1:d,a:s',
  Bopo: 'kq:1,93t:16,34:v',
  Brah: '1hq8:25,4:z,9',
  Brai: '7wg:73',
  Bugi: '54w:r,2:1',
  Buhd: '4lc:j',
  Cakm: '1hxc:1g,1:h',
  Cans: '3y8:hr,fk:1x,1ewq:f',
  Cari: '1f34:1c',
  Cham: 'xkw:1i,9:d,2:9,2:3',
  Cher: '3vk:2d,2:5,twy:27',
  Chrs: '1ho0:r',
  Copt: 'rm:d,80g:37,5:6',
  Cpmn: '1nyo:2q',
  Cprt: '1g5c:5,2,1:17,1:1,3,2',
  Cyrl: 'sg:3o,2:4o,4ls:a,4g,24,38n:v,nr4:2n,ham:1,18n4:1p,x',
  Deva: '1s0:28,4:e,2:p,vhc:v,mio:9',
  Diak: '1ji8:6,2,2:7,1:1,1:t,1:1,2:b,9:9',
  Dogr: '1jb4:1n',
  Dsrt: '1fcw:27',
  Dupl: '2fpc:2y,5:c,3:8,7:9,2:3',
  Egyp: '1o1s:ut,a:32y',
  Elba: '1fk0:13',
  Elym: '1hpc:m',
  Ethi: '3k0:20,1:3,2:6,1,1:3,2:14,1:3,2:w,1:3,2:6,1,1:3,2:e,1:1k,1:3,2:1u,' +
      '2:v,3:p,546:m,9:6,1:6,1:6,1:6,1:6,1:6,1:6,1:6,opu:5,2:5,2:5,9:6,1:6,' +
      '1qk1:6,1:3,1:1,1:e',
  Gara: '1h6o:11,3:s,8:1',
  Geor: '3a8:11,1,5,2:16,1:3,2a8:16,2:2,37k:11,1,5',
  Glag: '8ow:2n,2e1s:6,1:g,2:6,1:1,1:4',
  Gong: '1kdc:5,1:1,1:10,1:1,1:5,7:9',
  Gonm: '1kao:6,1:1,1:17,3,1:1,1:8,8:9',
  Goth: '1f74:q',
  Gran: '1ibk:3,1:7,2:1,2:l,1:6,1:1,1:4,2:8,2:1,2:2,2,6,5:6,2:6,3:4',
  Grek: 'og:3,1:2,2:3,1,4,1,1:2,1,1:j,1:1q,e:f,4yu:4,1e:4,4:4,2c,8w:l,2:5,' +
      '2:11,2:5,2:7,1,1,1,1:u,2:1g,1:e,1:d,2:5,1:i,2:2,1:8,87,rb2,gyi:26,h,' +
      '155r:1x',
  Gujr: '22p:2,1:8,1:2,1:l,1:6,1:1,1:4,2:9,1:2,1:2,2,f:3,2:b,7:6',
  Gukh: '1xq8:1l',
  Guru: '1z5:2,1:5,4:1,2:l,1:6,1:1,1:1,1:1,2,1:4,4:1,2:2,3,7:3,1,7:g',
  Hang: '3cw:73,5ym:1,75:2l,35:u,1t:u,nhd:s,hv:8mb,c:m,4:1c,7tw:u,3:5,2:5,' +
      '2:5,2:2',
  Hani: '96o:p,1:2g,c:5x,1b,1,p:8,e:3,qs:533,1s:g73,hkw:a5,2:2x,n48:1,c:6,' +
      'sg9:wyn,w:3dp,2:4gd,2:5rk,f:h9,1wi:f1,15u:3t6,5:6jt',
  Hano: '4kg:k',
  Hatr: '1gbk:i,1:1,5:4',
  Hebr: '13l:1i,8:q,4:5,1cfc:p,1:4,1,1:1,1:1,1:9',
  Hira: '9j5:2d,6:2,23q9:7y,i,t:2,crx',
  Hluw: '1s00:g6',
  Hmng: '1zpc:1x,a:9,1:6,1:k,5:i',
  Hmnp: '2n0g:18,3:d,2:9,4:1',
  Hung: '1h1c:1e,d:1e,7:5',
  Ital: '1f5s:z,9:2',
  Java: 'xhc:25,2:9,4:1',
  Kali: 'xds:19,1',
  Kana: '9lt:2h,2:2,6o:f,5s:1a,1:2f,14b2:9,1:18,ytu:3,1:6,1:1,1,7z:2,1e,e:3',
  Kawi: '1kow:g,1:14,3:s',
  Khar: '1gjk:3,1:1,5:7,1:2,1:s,2:2,4:9,7:8',
  Khmr: '4n4:2l,2:9,6:9,di:v',
  Khoj: '1i4g:h,1:1a',
  Kits: '20o4,5cr:d1,15',
  Knda: '2gw:c,1:2,1:m,1:9,1:4,2:8,1:2,1:3,7:1,5:2,1:3,2:9,1:2',
  Krai: '205c:1l',
  Kthi: '1hts:1u,a',
  Lana: '55s:1q,1:s,2:a,6:9,6:d',
  Laoo: '2v5:1,1,1:4,1:n,1,1:m,2:4,1,1:6,1:9,2:3',
  Latn: '1t:p,6:p,1b,f,5:m,1:u,1:cg,13:4,55n:11,6:1c,5:3,5:c,1:1x,1t:73,a9,' +
      'd,g:c,3x:1,6,r,h:14,253:v,o82:2t,3:29,k:e,mo:16,1:8,1:3,fpy:6,t6:p,' +
      '6:p,1lx:5,1:15,1:8,16it:u,6:5',
  Lepc: '5j4:1j,3:e,3:2',
  Limb: '4xs:u,1:b,4:b,4,3:b',
  Lina: '1fr4:8m,9:l,a:7',
  Linb: '1ekg:b,1:p,1:i,1:1,1:e,2:d,y:3e',
  Lisu: 'wk0:1b,o8g',
  Lyci: '1f28:s',
  Lydi: '1gdc:p,5',
  Mahj: '1hzk:12',
  Maka: '1ko0:o',
  Mand: '1mo:r,2',
  Mani: '1gow:12,4:b',
  Marc: '1k6o:v,2:l,1:d',
  Medf: '20cg:2i',
  Mend: '2oe8:5g,2:f',
  Merc: '1ggw:n,4:j,2:19',
  Mero: '1gg0:v',
  Mlym: '2kg:c,1:2,1:1e,1:2,1:5,4:f,2:p',
  Modi: '1iww:1w,b:9',
  Mong: '4qo:1,2,1:j,6:2g,7:16,1e45:c',
  Mroo: '1zk0:u,1:9,4:1',
  Mtei: 'xr4:m,5l:19,2:9',
  Mult: '1i80:6,1,1:3,1:e,1:a',
  Mymr: '35s:4f,u9s:u,2p:v,le8:j',
  Nagm: '2nrk:15',
  Nand: '1jmo:7,2:19,2:a',
  Narb: '1gn4:v',
  Nbat: '1g8w:u,8:8',
  Newa: '1iio:2j,1:4',
  Nkoo: '1j4:1m,2:2',
  Nshu: '20o1,cy6:az',
  Ogam: '4g0:s',
  Olck: '5lc:1b',
  Onao: '2nyo:16,4',
  Orkh: '1gxs:20',
  Orya: '269:2,1:7,2:1,2:l,1:6,1:1,1:4,2:8,2:1,2:2,7:2,4:1,1:4,2:h',
  Osge: '1fhs:z,4:z',
  Osma: '1fgg:t,2:9',
  Ougr: '1hm8:p',
  Palm: '1g80:v',
  Pauc: '1juo:1k',
  Perm: '1f80:16',
  Phag: 'x8g:1j',
  Phli: '1gtc:i,5:7',
  Phlp: '1gu8:h,7:3,c:6',
  Phnx: '1gcg:r,3',
  Plrd: '20hs:22,4:1k,7:g',
  Prti: '1gsg:l,2:7',
  Rjng: 'xf4:z,b',
  Rohg: '1h4w:13,8:9',
  Runr: '4gw:22,3:a',
  Samr: '1kw:19,2:e',
  Sarb: '1gm8:v',
  Saur: 'xa8:1x,8:b',
  Sgnw: '2l8g:i3,f:4,1:e',
  Shaw: '1ff4:1b',
  Shrd: '1i0w:2n,1vk:7',
  Sidd: '1itc:1h,2:11',
  Sidt: '1ge8:p',
  Sind: '1i9c:1m,5:9',
  Sinh: '2o1:2,1:h,3:n,1:8,1,2:6,3,4:5,1,1:7,6:9,2:2,1fcc:j',
  Sogd: '1hkg:15',
  Sogo: '1hj4:13',
  Sora: '1hw0:o,7:9',
  Soyo: '1jrk:2a',
  Sund: '5fk:1r,74:7',
  Sunu: '1k1s:x,e:9',
  Sylo: 'x6o:18',
  Syrc: '1ds:d,1:1n,2:2,7k:a',
  Tagb: '4m8:c,1:2,1:1',
  Takr: '1j0g:1l,6:9',
  Tale: '500:t,2:4',
  Talu: '51c:17,4:p,6:a,3:1',
  Taml: '29u:1,1:5,3:2,1:3,3:1,1,1:1,3:1,3:2,3:b,4:4,3:2,1:3,2,6,e:k,' +
      '1ih1:1d,d',
  Tang: '20o0,v:5bz,e8:u,2p:36',
  Tavt: 'xog:1u,o:4',
  Tayo: '2o5c:u,1:l,8:1',
  Telu: '2dc:c,1:2,1:m,1:f,2:8,1:2,1:3,7:1,1:2,1:1,2:3,2:9,7:8',
  Tfng: '8xc:1j,7:1,e',
  Tglg: '4jk:l,9',
  Thaa: '1hc:1d',
  Thai: '2rl:1l,5:r',
  Tibt: '2yo:1z,1:z,4:12,1:z,1:e,1:6,4:1',
  Tirh: '1im8:1z,8:9',
  Tnsa: '1zlc:26,1:9',
  Todr: '1fpc:1f',
  Tols: '1kfk:17,4:9',
  Toto: '2nbk:u',
  Tutg: '1if4:9,1,2,1:11,1:9,1,2,1:3,1:9,1:1,8:1',
  Ugar: '1f9c:t,1',
  Vaii: 'wlc:8b',
  Vith: '1fn4:a,1:e,1:6,1:1,1:a,1:e,1:6,1:1',
  Wara: '1jfk:2a,c',
  Wcho: '2ncw:1l,5',
  Xpeo: '1fa8:z,4:d',
  Xsux: '1kw0:pl,2u:32,1:4,b:5f',
  Yezi: '1hfk:15,1:2,2:1',
  Yiii: 'vls:wc,3:1i',
  Zanb: '1jpc:1z',
  Zinh: 'lc:33,7p:1,ck:a,q,kg:3,3ff:19,2:b,dg:2,1:c,1:6,4,6,3:1,5i:1r,ek:1,' +
      '5e:w,309:3,2z:1,14kl:f,g:d,r3,6a,38a,1138:19,2:m,f4:2,h:7,2:6,u:3,' +
      'h45u:6n',
  Zyyy: '0:1s,q:5,q:1a,1:e,1:4,n,v,ch:12,5:4,2:j,38,9,6,1,hp,6,e,3,w,4c,ec,' +
      '3l:1,yh,b9:3,82,167:2,1z:1,5n:1,1,y5,d,7:3,1:5,1:2,2,lh:b,2:2e,1:a,' +
      '3:a,1:e,h:x,1q:11,1:2,2:5,1:q,1:g,15:2,4:ih,m:a,l:pr,74:hf,2:3t,' +
      'e8:2l,b6:k,1,1:o,f:7,4:3,2j:1,3,2i:1,43:f,w:11,9,1c:1r,v:28,1b,2g:4n,' +
      '534:1r,hkw:x,2u:2,4l:9,6s,4g,az,e:1,g5u:1,5s:9,m:y,1:i,1:3,43,1:v,' +
      'q:5,q:a,a,19:1,1s:6,1:6,a:4,76:2,4:18,3:8,28:c,1f:18,6c:q,10o4:3,' +
      '318:70,3:c3,6:m,f:g,2n:37,1o:6t,a:12,2:1p,3:g,8:1,7:t,4:1o,5x:j,c:j,' +
      'c:2e,9:o,3r:2c,1:1y,1:1,2,2:1,2:3,1:b,1,1:6,1:1s,1:3,2:7,1:6,1:r,1:3,' +
      '1:4,1,3:6,1:9f,2:83,2:1d,41d:1v,24:1o,jm:17,4:2r,c:e,2:e,1:e,1:10,' +
      'a:4t,1k:p,1:1,d:17,4:8,7:1,e:5,4a:rc,3:g,3:c,3:61,6:b,4,f:b,4:1j,8:9,' +
      '6:13,8:t,2:b,4:1,e:8,13:9j,8:d,2:c,3:a,3:1k,1,4:f,2:b,4:9,7:42,1:2u,' +
      'gvly,u:2n',
});

// U+0000..U+10FFFF leaf General_Category values excluding implicit `Cn`.
const UCD_GC_BLOBS = Object.freeze({
  Cc: '0:v,2n:w',
  Cf: '4t,11u:5,m,5c,1d,ao:1,28,2zv,1ks:4,q:4,1d:4,1:9,17yn,6x:2,3b5,f,' +
      '6zm:f,qxs:3,43z:7,h406,u:2n',
  Co: '188w:4xr,jpc0:1ekd,2:1ekd',
  Ll: '2p:p,1m,15:n,1:7,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1:1,1,1,1,1,1,1,1,1:1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,2,1,1:2,2,1,2,3:1,4,2,3:2,2,2,1,1,2,1:1,1,2,3,1,2:1,2:2,6,2,2,1,1,' +
      '1,1,1,1,1,1:1,1,1,1,1,1,1,1,1,1:1,2,1,3,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1:6,2,2:1,1,4,1,1,1,1:1w,2:p,5d,1,3,3:2,' +
      'i,r:y,1:1,3:2,1,1,1,1,1,1,1,1,1,1,1,1:4,1,2,2:1,1f:1b,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,9,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,2,1,1,1,1,1,1:1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1c:14,287:16,2:2,' +
      'l4:5,1oi:8,1,39:17,1r:c,1:x,2u,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1:8,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1:8,8:5,a:7,8:7,8:5,a:7,8:7,8:d,2:7,8:7,8:7,8:4,1:1,6,3:2,1:1,' +
      '8:3,2:1,8:7,a:2,1:1,7m,3:1,3,r,4,4,2:1,8:3,4,1h,23v:1b,1,3:1,1,1,1,4,' +
      '1:1,1:5,5,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1:1,7,1,4,c:11,1,5,nwz,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,j,1,1,1,1,1,1,1,1,1,1,1,1,1,3r,1,' +
      '1,1,1,1,1:2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1:7,1,1,2,1,1,1,1,4,1,2,1:2,1,1,1,1,1,1,1,1,1,1,5,5,1,1,1,1,1,' +
      '1,1,4,1,2,1,1,1,1,1,1,1,q,3,mt:16,5:8,7:27,fnk:6,c:4,tl:p,y5:13,3s:z,' +
      '4b:a,1:e,1:6,1:1,1dv:1e,3h:l,27u:v,gw0:v,1n:o,k06:p,q:6,1:h,q:p,q:3,' +
      '1,1:6,1:a,q:p,q:p,q:p,q:p,q:p,q:p,q:p,q:p,q:r,s:o,1:5,q:o,1:5,q:o,' +
      '1:5,q:o,1:5,q:o,1:5,1,1f8:9,1:j,6:5,1yv:x',
  Lm: 'j4:h,4:b,e:4,7,1,3p,5,da,6e,4k:1,7h:1,4,v,9,3,4g,4n,yc,3j,fp,1cq,2z,' +
      'gz,cw:5,4u:1q,d,y:10,j5,d,g:c,2cf:1,6p,5b,d1,17:4,5,2p:1,2l:2,lxy,' +
      'yq:5,7i,36,s:1,3d:8,28,n,2w:3,3:1,d1,m,3t,30,l:1,2v:3,9,gli,19:1,' +
      '1k0:5,1:15,1:8,13n,w,9h,2z7,fae:3,e4:2,14:1,fa:c,1s:1,1,e:1,cn0:3,' +
      '1:6,1:1,9ip:1p,5l:6,q5,er,gb',
  Lo: '4q,f,74,4:3,5s:1,my:q,4:3,19:v,1:9,z:1,1:2q,1,o:1,a:2,2,g,1:t,t:2g,b,' +
      'o:w,l:l,16:o,7:a,5:n,1:6,g:14,1n:1h,3,i,7:9,g:e,4:7,2:1,2:l,1:6,1,' +
      '3:3,3,g,d:1,1:2,e:1,a,8:5,4:1,2:l,1:6,1:1,1:1,1:1,v:3,1,j:2,g:8,1:2,' +
      '1:l,1:6,1:1,1:4,3,i,f:1,n,b:7,2:1,2:l,1:6,1:1,1:4,3,u:1,1:2,f,h,1:5,' +
      '3:2,1:3,3:1,1,1:1,3:1,3:2,3:b,m,1g:7,1:2,1:m,1:f,3,q:2,1:1,2:1,u,4:7,' +
      '1:2,1:m,1:9,1:4,3,u:2,1:1,f:1,h:8,1:2,1:14,2,g,5:2,8:2,o:5,5:h,3:n,' +
      '1:8,1,2:6,1m:1b,1:1,c:5,1n:1,1,1:4,1:n,1,1:9,1:1,9,2:4,n:3,w,1r:7,' +
      '1:z,r:4,37:16,k,g:5,4:3,3,3:1,7:2,4:c,c,35:94,1:3,2:6,1,1:3,2:14,1:3,' +
      '2:w,1:3,2:6,1,1:3,2:e,1:1k,1:3,2:1u,11:f,35:h7,2:g,1:p,5:22,6:7,7:h,' +
      'd:i,e:h,e:c,1:2,f:1f,14,1v:y,1:1g,7:4,2:x,1,5:1x,a:u,1d:t,2:4,b:17,' +
      '4:p,1i:m,9:1g,4w:1a,h:7,1i:t,d:1,a:17,q:z,15:2,a:t,35:3,1:5,1:1,3,' +
      'u2:3,2d3:1j,o:m,9:6,1:6,1:6,1:6,1:6,1:6,1:6,1:6,fb,1h,4:2d,8,1:2h,4,' +
      '5:16,1:2l,h:v,1c:f,e8:533,1s:g7o,1:vq,1v:13,8:7f,4:f,a:1,1u,1d:1x,4p,' +
      '2v,3:6,1:2,1:3,1:m,t:1f,e:1d,1q:5,3,1:1,b:r,a:m,p:s,7:1a,19:4,2:8,' +
      'a:4,1:14,n:2,1:7,k:f,1:5,3,3:1d,1,3:1,2:4,2,1,o:1,3:a,7,e:5,2:5,2:5,' +
      '9:6,1:6,41:y,t:8mb,c:m,4:1c,6is:a5,2:2x,1v,1:9,1:c,1:4,1,1:1,1:1,' +
      '1:2z,x:a2,i:1r,2:1h,14:b,38:4,1:3q,2x:9,1:18,2:u,3:5,2:5,2:5,2:2,z:b,' +
      '1:p,1:i,1:1,1:e,2:d,y:3e,at:s,3:1c,1b:v,d:j,1:7,6:11,a:t,2:z,4:7,' +
      '3k:25,2q:13,8:1f,2k:1f,c:8m,9:l,a:7,48:5,2,1:17,1:1,3,2:m,a:m,9:u,' +
      '1t:i,1:1,a:l,a:p,6:p,12:1j,6:1,1s,f:3,1:2,1:s,16:s,3:s,z:7,1:r,r:1h,' +
      'a:l,a:i,d:h,32:20,53:z,12:3,1,8g:15,6:1,g:2,1:1,1k:s,a,8:l,16:h,1a:k,' +
      'r:m,c:1g,1l:1,2,d:18,w:o,q:z,t,2,8:y,3,c:1b,e:3,l,1,z:h,1:o,j:1,1r:6,' +
      '1,1:3,1:e,1:9,7:1a,12:7,2:1,2:l,1:6,1:1,1:4,3,i,c:4,u:9,1,2,1:11,1,p,' +
      '1,18:1g,i:3,k:2,u:1b,k:1,1,54:1a,15:3,10:1b,k,1n:16,d,1z:q,11:6,' +
      '55:17,5v:7,2,2:7,1:1,1:n,f,1,2m:7,2:12,g,1,s,a:13,7,l,b:19,j,i:20,' +
      '5j:w,v:8,1:10,h,1d:t,34:6,1:1,1:11,l,p:5,1:1,1:v,e,n:14,1:1,78:i,f,' +
      '1:c,1:x,3g,27:pl,6e:5f,218:2o,f:tr,h:5,p:32y,5:g6,5a1:t,1cy:fs,7:u,' +
      'h:26,h:t,i:1b,1f:k,5:i,c3:13,b9:22,5,4v:5p1,15:v,2p:36,6q5:82,f,t:2,' +
      '2,e:3,8:az,1s4:2y,5:c,3:8,7:9,6sw,dx:18,x,8x:t,i:17,dg:q,6d:t,2,5r:u,' +
      '1:2,1:1,1:6,2:4,9,69:6,1:3,1:1,1:e,1:5g,117:3,1:q,1:1,1,2,1:9,1:3,1,' +
      '1,6,4,1,1,1:2,1:1,1,2,1,1,1,1,1:1,1,2:3,1:6,1:3,1:3,1,1:9,1:g,5:2,' +
      '1:4,1:g,3es:wyn,w:3dp,2:4gd,2:5rk,f:h9,1wi:f1,15u:3t6,5:6jt',
  Lt: 'cl,2,2,12,5ud:7,8:7,8:7,c,f,1b',
  Lu: '1t:p,2t:m,1:6,x,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,2,1,1,1,1,1,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1:1,' +
      '1,1,3:1,1,1:1,1:2,2:3,1:1,1:2,3:1,1:1,1,1,1:1,1,2,1:1,1:2,1,1:1,3,7,' +
      '2,2,2,1,1,1,1,1,1,1,2,1,1,1,1,1,1,1,1,2,2,1:2,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,7:1,1:1,2,1:3,1,1,1,1,81,1,3,8,6,' +
      '1:2,1,1:1,1:g,1:8,z,2:2,3,1,1,1,1,1,1,1,1,1,1,1,5,2,1:1,2:1e,1c,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,9,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1:1,1,1,1,1,1,1,2,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,2:11,' +
      '289:11,1,5,k2:2d,1oz,6:16,2:2,8w,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,9,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,9:7,8:5,a:7,8:7,8:5,b,1,1,1,8:7,20:3,c:3,c:3,c:4,b:3,7a,4,3:2,' +
      '2:2,2,3:4,6,1,1,1:3,2:3,a:1,5,1p,22k:1b,1c,1:2,2,1,1,1:3,1,2,8:2,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,8,1,4,nyl,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,j,1,1,1,1,1,1,1,1,1,1,1,1,1,3r,1,1,1,1,1,1,3,1,1,1,1,1,1,' +
      '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,a,1,1:1,1,1,1,1,4,1,' +
      '2,1,3,1,1,1,1,1,1,1,1,1,1:4,1:4,1,1,1,1,1,1,1,1:3,1,1:1,1,1,1,1,1,1,' +
      '1,1,o,h7v:p,xx:13,3s:z,4c:a,1:e,1:6,1:1,1d6:1e,4d:l,27u:v,gw0:v,1s:o,' +
      'k07:p,q:p,q:p,q,1:1,2,2:1,2:3,1:7,q:p,q:1,1:3,2:7,1:6,r:1,1:3,1:4,1,' +
      '3:6,r:p,q:p,q:p,q:p,q:p,q:p,u:o,x:o,x:o,x:o,x:o,x,3ed:x',
  Mc: '1s3,1j,2:2,8:3,1:1,1e:1,1m:2,6:1,2:1,a,17,1m:2,1u,1m:2,8,1:1,1h:1,1m,' +
      '1,6:1,2:1,a,2u:1,1:1,3:2,1:2,a,15:2,1p:3,1p:1,1m,1:4,2:1,1:1,9:1,s,' +
      'e:1,1m:2,5:2,1:2,a,16:1,23:2,6:7,i:1,96:1,1r,4r:1,4,6,2:1,p:1,a:2,' +
      '2:6,l:1,2:5,2,a:2,1a0,u,3l,7:7,1:1,9m:3,2:2,4:1,1:5,68:1,1m,1,9,1:1,' +
      '8:5,41,1c,5,1:4,1:1,1p,u,4:1,2,1o,2:2,1,3:1,1c:7,8:1,4r,l,3sm:1,' +
      'noz:1,2,2g:1,1e:f,3y:1,1b,1c:1,4:1,2:2,32:1,2:1,o,19,1,31,2:1,5,6l:1,' +
      '1:1,1:1,1,jrn,1,3j,19:2,4:1,37,o:1,1n,1c:2,9:1,d,2l:2,3:1,1,4q:2,v:1,' +
      '1m:1,1:3,2:1,2:2,9,a:1,2c:2,7,2,1:3,1:1,1,2t:2,8:1,3,2y:2,6,1:3,2,' +
      '6l:2,6:3,2,35:2,8:1,1,31,1:1,6,2v,1:1,4,79:2,9,6v:5,1:1,4,2,1,3y:2,' +
      '8:3,4,2c,t:1,1q,5l,3,1,5j,e,2y,7,2,5x:4,4:1,1,9q:1,c,1c:1,8:1,1,' +
      'd0o:2,2sk:1i,2w:1,j8z:1,6:5',
  Me: 'w8:1,4dw,17i:3,1:2,qdn:2',
  Mn: 'lc:33,7n:4,7d:18,1,1:1,1:1,1,20:a,1c:k,g,2t:6,2:5,2:1,1:3,z,u:q,2j:a,' +
      '1m:8,9,o:3,1:8,1:2,1:4,17:2,1n:8,16:n,1:v,1j,1,4:7,4,3:6,a:1,t,1m,' +
      '4:3,8,k:1,q,2:1,1l,4:1,4:1,2:2,3,u:1,3,b:1,1l,4:4,1:1,4,k:1,m:5,1,1m,' +
      '2,1:3,8,7:1,b:1,u,1p,c,1e,3,1j,1:2,5:2,1:3,7:1,b:1,t,1m,2,6,5:1,k:1,' +
      's:1,1l:1,4:3,8,k:1,t,20,7:2,1,2i,2:6,c:7,2q,2:8,b:6,21:1,r,1,1,1j:d,' +
      '1:4,1:1,5:a,1:z,9,2u:3,1:5,1:1,2:1,p:1,4:2,g:3,d,2:1,6,f,jj:2,qa:2,' +
      't:1,u:1,u:1,1s:1,1:6,8,2:a,9,19:2,1,39:1,y,3a:2,4:1,9,6:2,63:1,2,1m,' +
      '1:6,1,1,2:7,6:9,2,1c:d,1:u,2:b,k:3,1c,1:4,1,5,14:8,c:1,w:3,2:1,1:2,' +
      '1k,1:1,3,1:2,1m:7,2:1,48:2,1:c,1:6,4,6,3:1,5i:1r,k0:c,4,3:b,2da:2,3x,' +
      '2o:v,fe:3,2z:1,n9w,4:9,w:1,28:1,7k,3,4,p:1,5,47:1,q:h,d,12:7,p:a,' +
      '1a:2,1c,2:3,2:1,13,1v:5,2:1,2:1,c,8,1b,1f,1:2,2:1,5:1,1,16:1,8,6m,2,' +
      '4,fn4,kh:f,g:f,r1,6a,45:4,1ae:2,1:1,5:3,14:2,4,4l:1,fx:3,1t:4,8t:1,' +
      '25:5,1y:a,1d:3,3f,1i:e,15,2:1,a:2,1d:3,2:1,7,1p:2,10:4,1:7,1q,c:1,' +
      '1g:8,a:3,2,2n:2,2,1:1,6,2,4d,3:7,l:1,1l:1,3,11:6,3:4,1y:5,d,1,1,e:1,' +
      '2d:7,2:2,1,n,2c:5,1,4:1,1:1,6m:3,6:1,1:1,r:1,2d:7,2,1:1,2y,1,2:5,1,' +
      '2t,1,2:3,1:4,77:8,1:1,74:1,1,4,40:3,2:1,4,w:9,14:5,2:3,8,9:5,2:2,' +
      '1a:c,1:1,5i,1:2,1,5l:6,1:5,1,2a:l,2:6,1:1,1:1,3e:5,3,1:1,1:6,1,20:1,' +
      '3,1,9n:1,b:1,1g:4,5,1,n,44l,6:e,8ug:b,3:2,1xc:4,1n:6,t4,1r:3,29,' +
      'f5k:1,3mp:19,2:m,f4:2,h:7,2:6,u:3,44:2,1iz:1i,4:1d,8,e,m:4,1:e,11s:6,' +
      '1:g,2:6,1:1,1:4,2s,4g:6,af,1p:3,e4:3,72:1,6r,2,7:1,5,d6:6,31:6,' +
      'gzhx:6n',
  Nd: '1c:9,17q:9,3q:9,5i:9,bg:9,3a:9,3a:9,3a:9,3a:9,3a:9,3a:9,3a:9,3a:9,' +
      '3a:9,2o:9,3a:9,1y:9,7q:9,1y:9,1fq:9,12:9,8c:9,3k:9,4m:9,6:9,52:9,' +
      '2e:9,3q:9,6:9,r7q:9,iu:9,12:9,5i:9,m:9,2e:9,ba:9,geu:9,13a:9,1om:9,' +
      '6:9,m4:9,3k:9,1o:9,40:9,7q:9,9i:9,3a:9,ae:9,2u:9,6:j,24:9,bq:9,2u:9,' +
      'ie:9,2e:9,6u:9,1y:9,1i:9,9y:9,d06:9,1t2:9,2e:9,3q:9,eu:9,iuu:9,' +
      '250:1d,1ts:9,bq:9,dy:9,6v:9,np:9,3o6:9',
  Nl: '4j2:2,227:y,2:3,2v2,p:8,e:2,nfv:9,hu8:1g,cs,8,3q:4,6cq:32,ex1:2',
  No: '4y:1,5,2:2,1th:5,ag:5,3c:2,3p:6,61:6,h:8,c1:9,tx:j,vn:9,dc,1at,3:5,' +
      '6:9,5i:f,15,k6:1n,26:l,hi:t,12h,wk:3,3u:9,u:7,1:e,w:9,13:e,n74:5,' +
      'hjl:18,1t:3,h:1,9h:q,10:3,110:7,p:6,13:8,23:4,m:5,4g:1,2:f,2:19,1s:8,' +
      '1g:1,u:2,23:4,2w:7,o:7,15:6,96:5,9s:u,4e:9,16:3,34:6,3q:j,aj:j,11h:1,' +
      'by:8,o7:i,nn:k,ex2:6,m6:m,js9:j,c:j,30:o,47i:8,pt:1m,1:2,1:3,24:18,' +
      '1:e,qq:c',
  Pc: '2n,6an:1,j,17tq:1,o:2,6n',
  Pd: '19,124,1f,2td,sl,1l5:5,2rl,2,v:1,4,s,ce,j,33,14ls:1,11,a,4p,2u8,8u',
  Pe: '15,1f,v,2wt,1,1ge,1wp,1j,f,hm,1,u,u6,1,1,1,1,1,1,28,w,1,1,1,1,b8,1,1,' +
      '1,1,1,1,1,1,1,1,1s,1,x,th,1,1,1,18,1,1,1,bw,1,1,1,1,3,1,1,1,2:1,14im,' +
      '61,t,1,1,1,1,1,1,1,3,h,1,1,4q,1f,v,2,2',
  Pf: '57,671,3,s,2q0,1,4,2,f,3',
  Pi: '4r,67g,2:1,2,p,2q0,1,4,2,f,3',
  Po: 'x:2,1:2,2,1,1:1,a:1,3:1,r,1w,5,e:1,7,ji,8,cy:5,15,1i,2,2,18:1,k:1,' +
      '1:1,d,1:2,22:3,2u,17:d,6h:2,1i:e,v,79:1,a,3w,3c,3d,au,c,a7,2i,a:1,' +
      '4o:e,1,34,22:4,4:1,33:5,4r,h0:8,lh,3g:2,1z:1,4d:2,1:2,11:5,1:3,8p:1,' +
      '60:1,3k:6,1:5,4g:1,a:6,s:2,3g:3,1n:4,1q:1,1s:7,b,n6:1,8:7,8:8,2:3,' +
      '2:2,3:a,1,1:9,2hm:3,1:1,34,3z:1,4:2,2,2:8,1:1,1,2:1,a:4,1:9,2:3,1,' +
      '1:c,2:2,bw:2,1l,59,mwy:1,7h:2,2r,a,37:5,ak:3,2e:1,14:2,1,1d:1,1b,' +
      '2p:c,g:1,3g:3,3i:1,g:1,6x,g84:6,2,m,k:1,2:3,3:2,1:3,7:2,6,1:1,45:2,' +
      '1:2,2,1,1:1,a:1,3:1,r,10,2:1,be:2,ik,1c,bi,kn,5j,v,7k:8,12,34:6,1u:6,' +
      '2h:3,mr,3o:4,18:3,59:6,31:1,1:3,3i:3,1c:1,27:3,4,d,1:2,2g:5,2z,8a:1,' +
      '1:1,36:4,a:1,1,2w,6y:m,2x:2,s:c,24,3m:2,70,7c:2,4b,2k:7,2b:2,1:4,' +
      '2l:9,5z,2n:4,16:1,hx:1,22:c,4v,vk:4,29o:1,bjv:1,3p,1t:4,8,fc:2,87:3,' +
      '93,f5o,5wn:4,29f,ny:1',
  Ps: '14,1e,v,2wu,1,1ge,1vi,3,12,1j,f,hm,1,u,u6,1,1,1,1,1,1,28,w,1,1,1,1,' +
      'b8,1,1,1,1,1,1,1,1,1,1,1s,1,x,th,1,1,1,p,i,1,1,1,bw,1,1,1,1,3,1,1,1,' +
      '2,14ip,5z,t,1,1,1,1,1,1,1,3,h,1,1,4q,1e,v,3,2',
  Sc: '10,3h:3,yx,3f,du:1,du:1,7,6t,7b,g5,1wb,1qc:x,qra,gxv,30,4a,63:1,3:1,' +
      '6ba:3,12ji,1ww',
  Sk: '2m,1,1z,6,4,3,eh:3,c:d,5:6,1,1:g,39,e:1,zm,4l0,1:2,b:2,d:2,d:2,d:1,' +
      '3a4:1,ndv:m,9:1,2v:1,r4,e:1,fuu:g,or,1,4i,1c7r:4',
  Sm: '17,g:2,1p,1,19,4,11,v,la,en:2,56j,d,13:2,d:2,3v,13:4,6,1w:4,5:1,4,2,' +
      '2,7,v:1,2,1,v:7f,w:1,2i,u:o,14:5,d1,9,1i:7,33,9c:4,2:u,a:f,74:3m,' +
      'm:1q,4:v,2:75,1c:k,2:5,1524,mw,1:2,4k,g:2,1p,1,3n,6:3,2ox:1,1274,1jk,' +
      'p,v,p,v,p,v,p,v,p,4ks:1,1y6:8',
  So: '4m,2,4,1,r5,7e:1,3j:1,5q,a,j:1,6v,eb,ad,3m:5,1,3o,5r,15,av:2,f,1:2,' +
      '2:5,k,1,1,3p:7,1:5,1:1,5:3,5h:1,kw:9,k3,k2,4d:x,9t:9,9:8,137:1,1:3,' +
      '1:1,a,1:1,6:5,1,1,1,4,b:1,e,1:1,1,1m:1,9:4,2:3,1:1,1:1,1:6,1:u,2:1,1,' +
      '1:u,7g:7,4:j,2:6,2:28,1:t,p:13,6:1z,m:a,29:25,m:52,1:8,1:1h,8:32,' +
      '1:6v,18:17,1s:73,e8:1b,l:1,6:12,2:3t,6d:5,9x:1,1a:p,1:2g,c:5x,q:f,4,' +
      'd:1,c,l:1,6:1,9c:1,4:9,w:11,9,g:u,b:t,8,f:v,a:12,f:8v,534:1r,h3k:1i,' +
      'o1:3,a:1,1,fx:2,g21:f,a5:f,1s:1,1i:7,19:2,dg,3,4:1,d:1,8p:8,1l:g,2:2,' +
      '1:c,3,1b:18,1a2:1,gf,so:7,1nq,1p1:7,4:g,eve:3,5,g2e,31f:6n,a:2,3:c3,' +
      '6:m,f:f,2o:37,1o:6t,a:12,2:1n,5:2,m:1,7:t,4:1o,l:1t,3,56:2e,x5:e7,' +
      '1j:3,1e:7,1:d,1:1,1c8,28s,3l,k1:17,4:2r,c:e,2:e,1:e,1:10,n:4g,1k:s,' +
      'd:17,4:8,7:1,e:5,4a:6y,5:k8,3:g,3:c,3:61,6:b,4,f:b,4:1j,8:9,6:13,8:t,' +
      '2:b,4:1,1q:9j,8:d,2:c,3:a,3:1k,1,4:f,2:b,4:9,7:42,1:2j,a',
  Zl: '6co',
  Zp: '6cp',
  Zs: 'w,3j,4bj,1vj:a,10,1b,334',
});

// U+0000..U+10FFFF Joining_Type values excluding implicit `U` (Non_Joining).
const UCD_JT_BLOBS = Object.freeze({
  C: '18g,c9,3s:2,32c,1ky',
  D: '17k,5,1,1:4,4:c,1:6,1:1,z:1,8:f,i:11,1:1,9,1,1:1,14:2,2,i:2,5:3,1:8,1,' +
      '1,1:1,v:a,3:e,2:3,1,2:2,2:5,22:w,2e:4,2,1:9,1,a,1:3,2,t,2:4,1,g:9,' +
      '5:1,2:5,1:e,30e,o:2g,e:x,1,sd1:1d,jf2:4,e:3,1:4,1:2,a:3,41,1,3:2,1:1,' +
      '1,2,s:1,9e:w,1,bj:1,1:1,2w:2,1:g,c:2,s:3,2:b,1a,1:1,4,2:1,1:1,1,2,5,' +
      '16wl:1v',
  L: 'x9u,jfe,9,fc,ju',
  R: '17m:3,1,1,5:3,l,14:2,1:2,g:h,12,2:8,1,1,2:1,1,o:1,w,4:4,4,9,1,1,2,t,' +
      'b:2,f:1,4,1:1,3:1,5i,5:1,1,a,1:2,e,1:1,5:i,b,r:2,1,2:1,6,1eyz,1,1:1,' +
      '3:4,a,3,2,a,41,1:2,3,2,1:1,1,n:3,ad,bj,34,w,v:1,1q:2,2:1,2,4:1,5',
  T: '4t,gi:33,7n:6,7b:18,1,1:1,1:1,1,20:a,1,1a:k,g,2t:6,2:5,2:1,1:3,x,1,' +
      'u:q,2j:a,1m:8,9,o:3,1:8,1:2,1:4,17:2,1n:8,16:n,1:v,1j,1,4:7,4,3:6,' +
      'a:1,t,1m,4:3,8,k:1,q,2:1,1l,4:1,4:1,2:2,3,u:1,3,b:1,1l,4:4,1:1,4,k:1,' +
      'm:5,1,1m,2,1:3,8,7:1,b:1,u,1p,c,1e,3,1j,1:2,5:2,1:3,7:1,b:1,t,1m,2,6,' +
      '5:1,k:1,s:1,1l:1,4:3,8,k:1,t,20,7:2,1,2i,2:6,c:7,2q,2:8,b:6,21:1,r,1,' +
      '1,1j:d,1:4,1:1,5:a,1:z,9,2u:3,1:5,1:1,2:1,p:1,4:2,g:3,d,2:1,6,f,jj:2,' +
      'qa:2,t:1,u:1,u:1,1s:1,1:6,8,2:a,9,19:2,1,39:1,y,3a:2,4:1,9,6:2,63:1,' +
      '2,1m,1:6,1,1,2:7,6:9,2,1c:19,2:b,k:3,1c,1:4,1,5,14:8,c:1,w:3,2:1,1:2,' +
      '1k,1:1,3,1:2,1m:7,2:1,48:2,1:c,1:6,4,6,3:1,5i:1r,ej,2:1,q:4,1d:4,5:5,' +
      '2o:w,2da:2,3x,2o:v,fe:3,2z:1,n9w:3,1:9,w:1,28:1,7k,3,4,p:1,5,47:1,' +
      'q:h,d,12:7,p:a,1a:2,1c,2:3,2:1,13,1v:5,2:1,2:1,c,8,1b,1f,1:2,2:1,5:1,' +
      '1,16:1,8,6m,2,4,fn4,kh:f,g:f,5r,6x:2,e9,6a,45:4,1ae:2,1:1,5:3,14:2,4,' +
      '4l:1,fx:3,1t:4,8t:1,25:5,1y:a,1d:3,3f,1i:e,15,2:1,a:2,1d:3,2:1,7,' +
      '1p:2,10:4,1:7,1q,c:1,1g:8,a:3,2,2n:2,2,1:1,6,2,4d,3:7,l:1,1l:1,3,' +
      '11:6,3:4,1y:5,d,1,1,e:1,2d:7,2:2,1,n,2c:5,1,4:1,1:1,6m:3,6:1,1:1,r:1,' +
      '2d:7,2,1:1,2y,1,2:5,1,2t,1,2:3,1:4,77:8,1:1,74:1,1,4,40:3,2:1,4,w:9,' +
      '14:5,2:3,8,9:5,2:2,1a:c,1:1,5i,1:2,1,5l:6,1:5,1,2a:l,2:6,1:1,1:1,' +
      '3e:5,3,1:1,1:6,1,20:1,3,1,9n:1,b:1,1g:4,5,1,n,445:g,6:e,8ug:b,3:2,' +
      '1xc:4,1n:6,t4,1r:3,29,f5k:1,1:3,3mk:19,2:m,f4:2,9:f,2:6,u:3,44:2,' +
      '1iz:1i,4:1d,8,e,m:4,1:e,11s:6,1:g,2:6,1:1,1:4,2s,4g:6,af,1p:3,e4:3,' +
      '72:1,6r,2,7:1,5,d6:6,31:7,gzat,u:2n,3k:6n',
});

const UCD_SCRIPT_LONG_NAMES = Object.freeze({
  'Adlm': 'Adlam', 'Aghb': 'Caucasian_Albanian', 'Ahom': 'Ahom',
  'Arab': 'Arabic', 'Armi': 'Imperial_Aramaic', 'Armn': 'Armenian',
  'Avst': 'Avestan', 'Bali': 'Balinese', 'Bamu': 'Bamum', 'Bass': 'Bassa_Vah',
  'Batk': 'Batak', 'Beng': 'Bengali', 'Berf': 'Beria_Erfe',
  'Bhks': 'Bhaiksuki', 'Bopo': 'Bopomofo', 'Brah': 'Brahmi',
  'Brai': 'Braille', 'Bugi': 'Buginese', 'Buhd': 'Buhid', 'Cakm': 'Chakma',
  'Cans': 'Canadian_Aboriginal', 'Cari': 'Carian', 'Cham': 'Cham',
  'Cher': 'Cherokee', 'Chrs': 'Chorasmian', 'Copt': 'Coptic',
  'Cpmn': 'Cypro_Minoan', 'Cprt': 'Cypriot', 'Cyrl': 'Cyrillic',
  'Deva': 'Devanagari', 'Diak': 'Dives_Akuru', 'Dogr': 'Dogra',
  'Dsrt': 'Deseret', 'Dupl': 'Duployan', 'Egyp': 'Egyptian_Hieroglyphs',
  'Elba': 'Elbasan', 'Elym': 'Elymaic', 'Ethi': 'Ethiopic', 'Gara': 'Garay',
  'Geor': 'Georgian', 'Glag': 'Glagolitic', 'Gong': 'Gunjala_Gondi',
  'Gonm': 'Masaram_Gondi', 'Goth': 'Gothic', 'Gran': 'Grantha',
  'Grek': 'Greek', 'Gujr': 'Gujarati', 'Gukh': 'Gurung_Khema',
  'Guru': 'Gurmukhi', 'Hang': 'Hangul', 'Hani': 'Han', 'Hano': 'Hanunoo',
  'Hatr': 'Hatran', 'Hebr': 'Hebrew', 'Hira': 'Hiragana',
  'Hluw': 'Anatolian_Hieroglyphs', 'Hmng': 'Pahawh_Hmong',
  'Hmnp': 'Nyiakeng_Puachue_Hmong', 'Hung': 'Old_Hungarian',
  'Ital': 'Old_Italic', 'Java': 'Javanese', 'Kali': 'Kayah_Li',
  'Kana': 'Katakana', 'Kawi': 'Kawi', 'Khar': 'Kharoshthi', 'Khmr': 'Khmer',
  'Khoj': 'Khojki', 'Kits': 'Khitan_Small_Script', 'Knda': 'Kannada',
  'Krai': 'Kirat_Rai', 'Kthi': 'Kaithi', 'Lana': 'Tai_Tham', 'Laoo': 'Lao',
  'Latn': 'Latin', 'Lepc': 'Lepcha', 'Limb': 'Limbu', 'Lina': 'Linear_A',
  'Linb': 'Linear_B', 'Lisu': 'Lisu', 'Lyci': 'Lycian', 'Lydi': 'Lydian',
  'Mahj': 'Mahajani', 'Maka': 'Makasar', 'Mand': 'Mandaic',
  'Mani': 'Manichaean', 'Marc': 'Marchen', 'Medf': 'Medefaidrin',
  'Mend': 'Mende_Kikakui', 'Merc': 'Meroitic_Cursive',
  'Mero': 'Meroitic_Hieroglyphs', 'Mlym': 'Malayalam', 'Modi': 'Modi',
  'Mong': 'Mongolian', 'Mroo': 'Mro', 'Mtei': 'Meetei_Mayek',
  'Mult': 'Multani', 'Mymr': 'Myanmar', 'Nagm': 'Nag_Mundari',
  'Nand': 'Nandinagari', 'Narb': 'Old_North_Arabian', 'Nbat': 'Nabataean',
  'Newa': 'Newa', 'Nkoo': 'Nko', 'Nshu': 'Nushu', 'Ogam': 'Ogham',
  'Olck': 'Ol_Chiki', 'Onao': 'Ol_Onal', 'Orkh': 'Old_Turkic',
  'Orya': 'Oriya', 'Osge': 'Osage', 'Osma': 'Osmanya', 'Ougr': 'Old_Uyghur',
  'Palm': 'Palmyrene', 'Pauc': 'Pau_Cin_Hau', 'Perm': 'Old_Permic',
  'Phag': 'Phags_Pa', 'Phli': 'Inscriptional_Pahlavi',
  'Phlp': 'Psalter_Pahlavi', 'Phnx': 'Phoenician', 'Plrd': 'Miao',
  'Prti': 'Inscriptional_Parthian', 'Rjng': 'Rejang',
  'Rohg': 'Hanifi_Rohingya', 'Runr': 'Runic', 'Samr': 'Samaritan',
  'Sarb': 'Old_South_Arabian', 'Saur': 'Saurashtra', 'Sgnw': 'SignWriting',
  'Shaw': 'Shavian', 'Shrd': 'Sharada', 'Sidd': 'Siddham', 'Sidt': 'Sidetic',
  'Sind': 'Khudawadi', 'Sinh': 'Sinhala', 'Sogd': 'Sogdian',
  'Sogo': 'Old_Sogdian', 'Sora': 'Sora_Sompeng', 'Soyo': 'Soyombo',
  'Sund': 'Sundanese', 'Sunu': 'Sunuwar', 'Sylo': 'Syloti_Nagri',
  'Syrc': 'Syriac', 'Tagb': 'Tagbanwa', 'Takr': 'Takri', 'Tale': 'Tai_Le',
  'Talu': 'New_Tai_Lue', 'Taml': 'Tamil', 'Tang': 'Tangut',
  'Tavt': 'Tai_Viet', 'Tayo': 'Tai_Yo', 'Telu': 'Telugu', 'Tfng': 'Tifinagh',
  'Tglg': 'Tagalog', 'Thaa': 'Thaana', 'Thai': 'Thai', 'Tibt': 'Tibetan',
  'Tirh': 'Tirhuta', 'Tnsa': 'Tangsa', 'Todr': 'Todhri',
  'Tols': 'Tolong_Siki', 'Toto': 'Toto', 'Tutg': 'Tulu_Tigalari',
  'Ugar': 'Ugaritic', 'Vaii': 'Vai', 'Vith': 'Vithkuqi',
  'Wara': 'Warang_Citi', 'Wcho': 'Wancho', 'Xpeo': 'Old_Persian',
  'Xsux': 'Cuneiform', 'Yezi': 'Yezidi', 'Yiii': 'Yi',
  'Zanb': 'Zanabazar_Square', 'Zinh': 'Inherited', 'Zyyy': 'Common',
  'Zzzz': 'Unknown',
});

const UCD_GC_LONG_NAMES = Object.freeze({
  'C': 'Other', 'Cc': 'Control', 'Cf': 'Format', 'Cn': 'Unassigned',
  'Co': 'Private_Use', 'Cs': 'Surrogate', 'L': 'Letter', 'LC': 'Cased_Letter',
  'Ll': 'Lowercase_Letter', 'Lm': 'Modifier_Letter', 'Lo': 'Other_Letter',
  'Lt': 'Titlecase_Letter', 'Lu': 'Uppercase_Letter', 'M': 'Mark',
  'Mc': 'Spacing_Mark', 'Me': 'Enclosing_Mark', 'Mn': 'Nonspacing_Mark',
  'N': 'Number', 'Nd': 'Decimal_Number', 'Nl': 'Letter_Number',
  'No': 'Other_Number', 'P': 'Punctuation', 'Pc': 'Connector_Punctuation',
  'Pd': 'Dash_Punctuation', 'Pe': 'Close_Punctuation',
  'Pf': 'Final_Punctuation', 'Pi': 'Initial_Punctuation',
  'Po': 'Other_Punctuation', 'Ps': 'Open_Punctuation', 'S': 'Symbol',
  'Sc': 'Currency_Symbol', 'Sk': 'Modifier_Symbol', 'Sm': 'Math_Symbol',
  'So': 'Other_Symbol', 'Z': 'Separator', 'Zl': 'Line_Separator',
  'Zp': 'Paragraph_Separator', 'Zs': 'Space_Separator',
});

const UCD_JT_LONG_NAMES = Object.freeze({
  'C': 'Join_Causing', 'D': 'Dual_Joining', 'L': 'Left_Joining',
  'R': 'Right_Joining', 'T': 'Transparent', 'U': 'Non_Joining',
});

export {
  UCD_GC_BLOBS,
  UCD_GC_LONG_NAMES,
  UCD_JT_BLOBS,
  UCD_JT_LONG_NAMES,
  UCD_PROPS_VERSION,
  UCD_SCRIPT_BLOBS,
  UCD_SCRIPT_LONG_NAMES,
};
