// Build-time title aliases, genre synonyms, and virtual genre corrections.
// Kept outside the browser runtime so the Svelte app never ships the legacy engine.
export const ALIASES = {
  'High Tension':['Switchblade Romance','Haute Tension'],
  'The End of the F***ing World':['The End of the Fucking World'],
  'One-Punch Man':['One Punch Man'],
  'Monster: The Jeffrey Dahmer Story':['Monster: The Jeffrey Dahmer Story','Monster','Dahmer - Monster: The Jeffrey Dahmer Story','Monster (Dahmer)'],
  'Shōgun':['Shogun'],
  'Star Wars: Episode VII – The Force Awakens':['Star Wars: The Force Awakens'],
  'Demon Slayer':['Demon Slayer: Kimetsu no Yaiba'],
  'It: Welcome to Derry':['IT: Welcome to Derry'],
  'F1: The Movie':['F1'],
  'Wake Up Dead Man: A Knives Out Mystery':['Wake Up Dead Man'],
  'The Fantastic Four: First Steps':['Fantastic Four: First Steps'],
  'Mission: Impossible – The Final Reckoning':['Mission: Impossible - The Final Reckoning'],
  'Mission: Impossible – Rogue Nation':['Mission: Impossible - Rogue Nation'],
  'Mission: Impossible – Fallout':['Mission: Impossible - Fallout'],
  'Mission: Impossible – Dead Reckoning Part One':['Mission: Impossible - Dead Reckoning Part One'],
  'The Hunger Games: Mockingjay – Part 1':['The Hunger Games: Mockingjay - Part 1'],
  'The Hunger Games: Mockingjay – Part 2':['The Hunger Games: Mockingjay - Part 2'],
  'John Wick: Chapter 3 – Parabellum':['John Wick: Chapter 3 - Parabellum'],
  'Dune: Part One':['Dune'],
  'Glass Onion: A Knives Out Mystery':['Glass Onion'],
  'El Camino: A Breaking Bad Movie':['El Camino'],
  'Birds of Prey':['Birds of Prey (and the Fantabulous Emancipation of One Harley Quinn)'],
  'Joker: Folie à Deux':['Joker: Folie a Deux'],
  'Spider-Man: Across the Spider-Verse':['Spider-Man: Across the Spider-Verse'],
  'The Super Mario Bros. Movie':['The Super Mario Bros. Movie','Super Mario Bros Movie'],
  'KPop Demon Hunters':['KPop Demon Hunters','K-Pop Demon Hunters'],
  'Thunderbolts*':['Thunderbolts*','Thunderbolts'],
  'Obsession':['Obsession'],
  'Special Ops: Lioness':['Lioness','Special Ops Lioness']
};

export const GENRE_SEARCH_TERMS = [['أكشن','action'],['مغامرة','adventure'],['دراما','drama'],['كوميديا','comedy'],['كوميديا سوداء','black comedy dark comedy'],['جريمة','crime'],['إثارة','thriller suspense'],['رعب','horror'],['رعب نفسي','psychological horror'],['غموض','mystery'],['خيال علمي','science fiction sci fi'],['فانتازيا','fantasy'],['رسوم متحركة','animation animated'],['أنمي','anime japanese animation'],['مسلسلات قصيرة','miniseries limited series'],['وثائقي','documentary'],['تاريخي','history historical'],['سيرة ذاتية','biography biographical'],['رومانسية','romance'],['موسيقى','music musical'],['حرب','war'],['عائلي','family'],['رياضة','sport sports'],['غربي','western'],['أخبار','news current affairs'],['حواري','talk show talk-show'],['طبي','medical'],['طبيعة','nature'],['علمي','science'],['قانوني','legal courtroom'],['واقعي','reality factual'],['خيال','fiction fantasy'],['تجسس','spy espionage'],['سخرية','satire parody'],['سياسي','political'],['إثارة نفسية','psychological thriller'],['إثارة سياسية','political thriller'],['مراهقون','teen young adult'],['بقاء','survival'],['نفسي','psychological']];

function normalizeTitle(v){
  return String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
   .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
   .replace(/&/g,' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g,' ').replace(/\s+/g,' ').trim();
}
export const ANIME_TITLES = new Set(['Attack on Titan','One-Punch Man','My Hero Academia','Demon Slayer','Cyberpunk: Edgerunners','Castlevania','Bleach: Thousand-Year Blood War','Chainsaw Man','Solo Leveling','The Ribbon Hero','Violet Evergarden','Pluto','Vinland Saga','Jujutsu Kaisen','Spy x Family','Tokyo Revengers','Blue Period','Dorohedoro','Devilman Crybaby','Beastars','Great Pretender','Baki','Record of Ragnarok','Kengan Ashura','JoJo’s Bizarre Adventure','Your Name.','Suzume','The Boy and the Heron','A Silent Voice','Weathering with You','I Want to Eat Your Pancreas','Demon Slayer: Kimetsu no Yaiba - The Movie: Mugen Train','Jujutsu Kaisen 0','The First Slam Dunk','Look Back','A Whisker Away','Bubble'].map(normalizeTitle));
export const PSYCHOLOGICAL_HORROR_TITLES = new Set(['The Haunting of Hill House','The Haunting of Bly Manor','Midnight Mass','The Fall of the House of Usher','Marianne','Archive 81','Brand New Cherry Flavor','The Outsider','Servant','The Babadook','The Witch','Hereditary','Midsommar','Black Swan','The Lighthouse','Saint Maud','Possessor','I’m Thinking of Ending Things','The Killing of a Sacred Deer','The Night House','The Lodge','Men','The Substance','Longlegs','Oddity','Cuckoo','The First Omen'].map(normalizeTitle));
export const LIMITED_SERIES_TITLES = new Set(["The Queen's Gambit",'Unbelievable','When They See Us','Godless','The Haunting of Hill House','Midnight Mass','The Fall of the House of Usher','Baby Reindeer','Eric','One Day','The Eternaut','The Final Problem','The East Palace','Maid','The Night Of','Chernobyl','Alias Grace','Maniac','The Spy','Hollywood','The Serpent','Behind Her Eyes','Clickbait','The Stranger','The Watcher','The Perfect Couple','Bodies','Griselda','Painkiller','The Days','The Playlist','The English Game','Self Made','The Queen of Flow','Band of Brothers','The Pacific','The Haunting of Bly Manor','Mare of Easttown','Sharp Objects','The Act','The Dropout','The Offer','The Staircase','The Undoing','The Little Drummer Girl','Escape at Dannemora','Olive Kitteridge','Fosse/Verdon','Mrs. America','The Looming Tower','The Loudest Voice','Bodyguard','Collateral','The Investigation','The Night Manager','The Sympathizer','A Very English Scandal','The Honourable Woman','The Assets','Devs','The Plot Against America','The Night Of'].map(normalizeTitle));
