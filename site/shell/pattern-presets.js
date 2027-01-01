// Raw preset data for the shared pattern renderer. Steps use the pattern actions (docs: unified patterns design).
// CoF rows are copied from the Circle of Fifths standalone, with A1-A4 written as 1-4; each is an 8-step 8th pattern.
(globalThis.Harmonia ||= {}).patternPresets = {
  cof: [
  ['campfire','Strumming & Acoustic','Campfire Strum','D - D U - U D U'],
  ['folk-basic','Strumming & Acoustic','Folk Down-Up','D - D U D - D U'],
  ['island','Strumming & Acoustic','Island / Pop','D - D U - U D -'],
  ['ballad-pad','Strumming & Acoustic','Whole Bar Ring','D - - - - - - -'],
  ['half-pulse','Strumming & Acoustic','Half-Note Pulse','D - - - D - - -'],
  ['quarter','Strumming & Acoustic','Quarter Strums','D - D - D - D -'],
  ['chuck-pop','Strumming & Acoustic','Acoustic Chuck','D - X U - U X U'],
  ['travis','Fingerpicking & Arpeggios','Travis Pick','B 3 2 4 B 3 2 4'],
  ['arp-up','Fingerpicking & Arpeggios','Arpeggio Rise','1 2 3 4 3 2 3 4'],
  ['arp-wave','Fingerpicking & Arpeggios','Arpeggio Wave','B 2 3 4 3 2 1 2'],
  ['pinch-folk','Fingerpicking & Arpeggios','Bass-Pinch','B - H 2 B 3 H -'],
  ['waltz-arp','Fingerpicking & Arpeggios','Rolling 8ths','B 2 3 4 B 2 3 4'],
  ['classical','Fingerpicking & Arpeggios','Classical P-I-M-A','B 2 3 4 1 2 3 4'],
  ['rock-drive','Rock, Country & Blues','Driving 8ths','D D D D D D D D'],
  ['alt-rock','Rock, Country & Blues','Alt-Rock Push','D - D D - U D U'],
  ['boom-chick','Rock, Country & Blues','Country Boom-Chick','B - H - B - H U'],
  ['train-beat','Rock, Country & Blues','Country Train','B H X H B H X U'],
  ['blues-shuf','Rock, Country & Blues','Blues Shuffle','D - U D - U D -'],
  ['punk-mute','Rock, Country & Blues','Palm-Mute Chug','B B D B B B D X'],
  ['jazz-comp','Jazz, Soul & R&B','Jazz Comping','D - - H - - D -'],
  ['charleston','Jazz, Soul & R&B','Charleston Feel','D - - U - - - -'],
  ['neo-soul','Jazz, Soul & R&B','Neo-Soul Pocket','B - H U - X H -'],
  ['rnb-swell','Jazz, Soul & R&B','R&B Pluck & Rest','D - 3 4 - X H -'],
  ['funk-skank','Jazz, Soul & R&B','Funk Scratch','D X U X D X U U'],
  ['bossa','Latin & World','Bossa Nova','B H - H B - H -'],
  ['reggae','Latin & World','Reggae Offbeat','- - H - - - H -'],
  ['rumba','Latin & World','Rumba Flamenca','D - U X - U D U'],
  ['tresillo','Latin & World','Tresillo / Reggaeton','D - - D - - D -']
  ],
  classics: [
    {id:'h-ballad',name:'Ballad',subdiv:'16',bars:1,steps:{0:'B',4:'D',8:'D',12:'D'},accents:{0:2,4:0,8:0,12:0}},
    {id:'h-waltz',name:'Waltz',subdiv:'3',bars:1,steps:{0:'B',4:'H',8:'H'},accents:{0:2,4:0,8:0}},
    {id:'h-syncopated',name:'Syncopated',subdiv:'16',bars:1,steps:{0:'D',3:'H',6:'H',10:'H',13:'H'},accents:{0:2}},
    {id:'h-drive8',name:'Driving Eighths',subdiv:'8',bars:1,steps:{0:'D',1:'H',2:'D',3:'H',4:'D',5:'H',6:'D',7:'H'},accents:{0:2,2:2,4:2,6:2,1:0,3:0,5:0,7:0}},
    {id:'h-arp-up',name:'Arpeggio Up',subdiv:'8',bars:1,steps:{0:'N',1:'N',2:'N',3:'N',4:'N',5:'N',6:'N',7:'N'},accents:{}},
    {id:'h-arp-down',name:'Arpeggio Down',subdiv:'8',bars:1,steps:{0:'T',1:'3',2:'2',3:'1',4:'T',5:'3',6:'2',7:'1'},accents:{}}
  ],
  // 3/4 presets, one bar each: [id, name, subdiv, steps, accents].
  waltz: [
  ['w-waltz','Waltz','4','B H H','2 0 0'],
  ['w-quarter','Quarter strums','4','D D D','1 1 1'],
  ['w-folk','Folk strum','8','D - D U D U','1 1 1 1 1 1'],
  ['w-broken','Broken chord','8','1 2 3 2 3 2','1 1 1 1 1 1'],
  ['w-jazz','Jazz waltz','8','B - - H - -','2 1 1 1 1 1'],
  ['w-accent1','Accented 1','4','D D D','2 0 0'],
  ['w-rise','Rising arpeggio','8','N N N N N N','1 1 1 1 1 1'],
  ['w-upback','Up and back','8','1 2 3 T 3 2','1 1 1 1 1 1'],
  ['w-waltzarp','Waltz arpeggio','8','B - 2 3 T 3','2 1 1 1 1 1']
  ]
};
