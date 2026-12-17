// Each character is one square of the sprite. Shared colors keep the interface consistent.
const palette = {
  x:'#140f36', d:'#392858', w:'#fffdf4', i:'#cdeaff', b:'#80a5ef', l:'#5070cf',
  y:'#ffdb3a', a:'#ff9825', o:'#bf5429', f:'#fff5a4', r:'#f53649', p:'#ff8480',
  m:'#ac2246', g:'#3ee49b', t:'#0ea88a', h:'#176682', u:'#ae88ff', v:'#8150c0',
  c:'#7df6ff', n:'#62403e', s:'#ffb16f', e:'#e5774c', z:'#ffc994'
};

const sprites = {
  'Navidad en el mundo': [
    '.....xxxxxx.....','...xxggccccxx...','..xcggggcccbbx..','.xcggggccbbbgtx.',
    '.xcgcgcccbbgggx.','xcccbccbbbbgggtx','xcbgggbbbbbbbttx','xcgggggbbbbbbbbx',
    'xbbtgggggbbgggbx','xbbbtgggbbggggtx','xlbbtggbbbgggttx','.xlbtgbbbbbttlx.',
    '.xllttbbbbbtllx.','..xllbbbblltlx..','...xxllllllxx...','.....xxxxxx.....'
  ],
  trophy: [
    '....xxxxxxxxxx....',
    '...xfyyyyyyyayx...',
    '.xxxfyyyyyyyaaxxx.',
    'xfyxfyfyyyyyaaxfyx',
    'xaxxfyfyyyyyaaxxax',
    'xaxxfyyyyyyyaaxxax',
    'xayxyyyyyyyyaaxyax',
    '.xaaxyyyyyyaaxaax.',
    '..xxoxyyyyaaxoxx..',
    '....xxaaaaaaxx....',
    '......xooaax......',
    '.......xyax.......',
    '.......xyax.......',
    '.....xxfyaxx......',
    '....xfyyyyyaax....',
    '...xxxxxxxxxxxx...',
    '...xnnyyyyyannx...',
    '...xxxxxxxxxxxx...'
  ],
  sound: [
    '........w.......','.......ww...w...','......www....w..','.....wwww.w...w.',
    '.wwwwwwww..w..w.','.wwwwwwww...w..w','.wwwwwwww...w..w','.wwwwwwww...w..w',
    '.wwwwwwww...w..w','.iiiiiiii..w..w.','.....iiii.w...w.','......iii....w..',
    '.......ii...w...','........i.......'
  ],
  mute: [
    '........w.......','.......ww.......','......www.......','.....wwww.......',
    '.wwwwwwww.r...r.','.wwwwwwww..r.r..','.wwwwwwww...r...','.wwwwwwww..r.r..',
    '.wwwwwwww.r...r.','.iiiiiiii.......','.....iiii.......','......iii.......',
    '.......ii.......','........i.......'
  ],
  gear: [
    '......wwww......','......wwww......','..ww.wwwwww.ww..','.wwwwwwwwwwwwww.',
    '..wwwwwwwwwwww..','..wwww....wwww..','wwwww......wwwww','wwwww......wwwww',
    'wwwww......wwwww','iiiww......wwiii','..iwww....wwwi..','..iwwwwwwwwwwi..',
    '.iiwwwwwwwwwwii.','..ii.iiiiii.ii..','......iiii......','......iiii......'
  ],
  gamepad: [
    '....xxxxx......xxxxx....','...xwwwwwxxxxxxwwwwwx...','..xwwwwwwwwwwwwwwwwwix..',
    '..xwwwwwwwwwwwwwwwwwix..','.xwwwwxxwwwwwwwwwrrwwix.','.xwwwixxiiwwwwwwwmmwwix.',
    '.xwwxxxxxxwwwwwggwwyyix.','xwwwxxxxxxwwwwwttwwaaixx','xwwwiixxiiwxxwwwibbwwiix',
    'xwwwwwxxwwwwwwwwwllwwiix','xwwwwwwwwiiiiiiiiwwwwiix','xwwiiiiiibbbbbbbbiiiiibx',
    'xwiibbbxxxxxxxxxxbbbiibx','xiibbx............xbbiibx','xbbbx..............xbbbx',
    '.xxx................xxx.'
  ],
  people: [
    '.....xxxxx....xxxx....','....xfyyyaaxxxppprx...',
    '...xfyyyyyaaxpppprrx..','...xyyyyyyaaxprrrrrx..','...xyyyyyyaaxprrrrrx..',
    '...xayyyyyaaxrrrrrmx..','....xaaaaooxxrrrrmx...','.....xooox...xmmmx....',
    '....xxxxxxx.xxxxxxx...','..xxfyyyyyaxxppprrrxx.','.xfyyyyyyyyaaxrrrrrrmx',
    'xfyyyyyyyyyyaaxrrrrrmx','xyyyyyyyyyyyaaxrrrrrmx','xaaaaaaaaaaaaaxmmmmmmx',
    'xxxxxxxxxxxxxxxxxxxxxx'
  ],
  book: [
    '...xxxxxx.....xxxxxx...','..xwwwwwwx...xwwwwwwx..','.xwwwwwwwwxxxwwwwwwwwx.',
    'xrxwwwwwwwwxwwwwwwwwxrx','xrxwbbbbbbwxwwbbbbwwxrx','xrxwwwwwwwixwwwwwwwwxrx',
    'xrxwbbbbbwixwwbbbbwwxrx','xrxwwwwwwwixwwwwwwwwxrx','xrxwbbbbbwixwwbbbwwwxrx',
    'xrxwwwwwwwixwwwwwwwwxrx','xrxiiiiiiiixiiiiiiiixrx','xrmxxxxxxxxixxxxxxxxmrx',
    'xrrrrrrrrrmimrrrrrrrrrx','xxxxxxxxxxrmrxxxxxxxxxx','..........xxx..........'
  ],
  Canciones: [
    '..........xxx.','.......xxxggx.','....xxxgggggx.','...xcgggggggx.',
    '...xgggxxxtgx.','...xgxx..xggx.','...xgx...xggx.','...xgx...xggx.','...xgx..xxggx.',
    '..xxgx.xcgggx.','.xcggx.xgggtx.','xcgggx.xgttx..','xgggtx..xxx...','xgttx.........','.xxx..........'
  ],
  Películas: [
    '..........xxx..','......xxxxwblx.','..xxxxwbblwbbx.','.xwwblwwbxxxx..',
    '.xwibxxxx......','.xxxx..........','.xwwllwwllwwllx','.xibllbbllbbllx','.xxxxxxxxxxxxxx',
    '.xddddwdddddddx','.xddddwwwdddddx','.xddddwwwwddddx','.xddddwwddddddx','.xddddddddddddx','.xxxxxxxxxxxxxx'
  ],
  Biblia: [
    '..xxxxxxxxxxx..','.xprrrrrrrmmax.','xmirrrrrrrrmax.','xmirrrfyrrrmax.',
    'xmirrryyrrrmax.','xmirfyyyyyrmax.','xmirrryyrrrmax.','xmirrryyrrrmax.','xmirrryyrrrmax.',
    'xmirrrrrrrrmax.','xmxxxxxxxxxxxx.','xwiiiiiiiiiwx..','xibbbbbrrbbbx..','.xxxxxxrrxxxx..','.......r.......'
  ],
  Historia: [
    '...xxxxxxxxxx..','..xfwwfffffffxx','..xfwfffffffaxz' ,'..xfwoooooofaxx',
    '..xfwfffffffax.','..xfwoooooffax.','..xfwfffffffax.','..xfwoooorrrax.',
    '..xfwfffrpprrx.','..xfwfffrrrrrx.','..xzzzzzzrmraz.','.xxxxxxxxrmrax.','xfwwfffffmmfax.',
    'xayyyyyyyyyax..','.xxxxxxxxxxx...'
  ],
  Tradiciones: [
    '.......y.......','.....yyyyy.....','......yay......','.....xgggx.....','....xcggggx....',
    '...xgggrgtgx...','..xttggrgtttx..','....xgggttx....','...xggygggrx...','..xgggggrggtx..',
    '.xttrgggggtttx.','...xgggggygx...','..xggrgggggtx..','.xgggggggrggtx.','xtttttttttttttx','......xnx......'
  ],
  Sabores: [
    '.....xxxxx.....','....xzzzssx....','....xsnsnsx....','....xsssssx....','....xswwwex....',
    '.xxxxssssexxxx.','xzssssssssssssx','xswssssrsssswsx','xswssssssssswex',
    '.xxxessgssexxx.','....xsssssx....','...xsssxsssx...','..xswsxxxswex..','.xswwsx.xswwex.',
    '.xsssex.xsssex.','..xxxx...xxxx..'
  ]
};

const icons = {};
for (const [key, rows] of Object.entries(sprites)) {
  const paths = {};
  const width = Math.max(...rows.map(row => row.length));
  rows.forEach((row, y) => [...row].forEach((color, x) => {
    if (color !== '.') paths[color] = (paths[color] || '') + 'M' + x + ' ' + y + 'h1v1h-1Z';
  }));
  icons[key] = '<svg aria-hidden="true" class="sprite" viewBox="0 0 ' + width + ' ' + rows.length + '" shape-rendering="crispEdges">' +
    Object.entries(paths).map(([color, path]) => '<path fill="' + palette[color] + '" d="' + path + '"/>').join('') + '</svg>';
}

export function icon(key) {
  return icons[key] || icons.Tradiciones;
}
