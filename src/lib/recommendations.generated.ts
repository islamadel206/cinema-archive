export type RecommendationCategory = 'game-night' | 'crime-action' | 'mystery-dark';

export interface CuratedRecommendation {
  uid: string;
  category: RecommendationCategory;
  priority: number;
}

// Generated only from the externally researched, reviewed shortlist.
export const curatedRecommendations: CuratedRecommendation[] = [
  {
    "uid": "ca-archive-movie-2016-the-nice-guys",
    "category": "game-night",
    "priority": 1
  },
  {
    "uid": "ca-archive-movie-2005-kiss-kiss-bang-bang",
    "category": "game-night",
    "priority": 2
  },
  {
    "uid": "ca-archive-movie-2007-hot-fuzz",
    "category": "game-night",
    "priority": 3
  },
  {
    "uid": "ca-archive-movie-2010-the-other-guys",
    "category": "game-night",
    "priority": 4
  },
  {
    "uid": "ca-archive-movie-2012-21-jump-street",
    "category": "game-night",
    "priority": 5
  },
  {
    "uid": "ca-archive-movie-2011-horrible-bosses",
    "category": "game-night",
    "priority": 6
  },
  {
    "uid": "ca-archive-movie-2018-tag",
    "category": "game-night",
    "priority": 7
  },
  {
    "uid": "ca-archive-movie-2009-the-hangover",
    "category": "game-night",
    "priority": 8
  },
  {
    "uid": "ca-archive-movie-2010-date-night",
    "category": "game-night",
    "priority": 9
  },
  {
    "uid": "ca-archive-movie-2000-the-whole-nine-yards",
    "category": "game-night",
    "priority": 10
  },
  {
    "uid": "ca-archive-movie-1985-clue",
    "category": "game-night",
    "priority": 11
  },
  {
    "uid": "ca-archive-movie-2018-the-spy-who-dumped-me",
    "category": "game-night",
    "priority": 12
  },
  {
    "uid": "ca-archive-movie-2023-murder-mystery-2",
    "category": "game-night",
    "priority": 13
  },
  {
    "uid": "ca-archive-movie-2013-the-heat",
    "category": "game-night",
    "priority": 14
  },
  {
    "uid": "ca-archive-movie-2010-due-date",
    "category": "game-night",
    "priority": 15
  },
  {
    "uid": "ca-archive-movie-2011-30-minutes-or-less",
    "category": "game-night",
    "priority": 16
  },
  {
    "uid": "ca-archive-movie-2014-let-s-be-cops",
    "category": "game-night",
    "priority": 17
  },
  {
    "uid": "ca-archive-movie-2011-the-hangover-part-ii",
    "category": "game-night",
    "priority": 18
  },
  {
    "uid": "ca-archive-movie-2001-rat-race",
    "category": "game-night",
    "priority": 19
  },
  {
    "uid": "ca-archive-movie-2008-tropic-thunder",
    "category": "game-night",
    "priority": 20
  },
  {
    "uid": "ca-archive-movie-2022-the-unbearable-weight-of-massive-talent",
    "category": "game-night",
    "priority": 21
  },
  {
    "uid": "ca-archive-movie-2017-logan-lucky",
    "category": "game-night",
    "priority": 22
  },
  {
    "uid": "ca-archive-movie-1988-a-fish-called-wanda",
    "category": "game-night",
    "priority": 23
  },
  {
    "uid": "ca-archive-movie-2014-the-grand-budapest-hotel",
    "category": "game-night",
    "priority": 24
  },
  {
    "uid": "ca-archive-movie-2015-the-man-from-u-n-c-l-e",
    "category": "game-night",
    "priority": 25
  },
  {
    "uid": "ca-archive-movie-2022-the-lost-city",
    "category": "game-night",
    "priority": 26
  },
  {
    "uid": "ca-archive-movie-1998-the-big-lebowski",
    "category": "game-night",
    "priority": 27
  },
  {
    "uid": "ca-archive-movie-2008-in-bruges",
    "category": "game-night",
    "priority": 28
  },
  {
    "uid": "ca-archive-movie-2012-seven-psychopaths",
    "category": "game-night",
    "priority": 29
  },
  {
    "uid": "ca-archive-movie-2020-the-kid-detective",
    "category": "game-night",
    "priority": 30
  },
  {
    "uid": "ca-archive-movie-2022-see-how-they-run",
    "category": "game-night",
    "priority": 31
  },
  {
    "uid": "ca-archive-movie-1993-manhattan-murder-mystery",
    "category": "game-night",
    "priority": 32
  },
  {
    "uid": "ca-archive-movie-2006-the-pink-panther",
    "category": "game-night",
    "priority": 33
  },
  {
    "uid": "ca-archive-movie-1984-beverly-hills-cop",
    "category": "game-night",
    "priority": 34
  },
  {
    "uid": "ca-archive-movie-1989-the-burbs",
    "category": "game-night",
    "priority": 35
  },
  {
    "uid": "ca-archive-movie-2011-the-guard",
    "category": "game-night",
    "priority": 36
  },
  {
    "uid": "ca-archive-movie-1997-the-man-who-knew-too-little",
    "category": "game-night",
    "priority": 37
  },
  {
    "uid": "ca-archive-movie-1973-the-sting",
    "category": "game-night",
    "priority": 38
  },
  {
    "uid": "ca-archive-movie-1972-sleuth",
    "category": "game-night",
    "priority": 39
  },
  {
    "uid": "ca-archive-movie-2014-horrible-bosses-2",
    "category": "game-night",
    "priority": 40
  },
  {
    "uid": "ca-archive-movie-2019-the-gentlemen",
    "category": "crime-action",
    "priority": 1
  },
  {
    "uid": "ca-archive-movie-2001-ocean-s-eleven",
    "category": "crime-action",
    "priority": 2
  },
  {
    "uid": "ca-archive-movie-2022-bullet-train",
    "category": "crime-action",
    "priority": 3
  },
  {
    "uid": "ca-archive-movie-2014-kingsman-the-secret-service",
    "category": "crime-action",
    "priority": 4
  },
  {
    "uid": "ca-archive-movie-2017-baby-driver",
    "category": "crime-action",
    "priority": 5
  },
  {
    "uid": "ca-archive-movie-2014-22-jump-street",
    "category": "crime-action",
    "priority": 6
  },
  {
    "uid": "ca-archive-movie-2016-deadpool",
    "category": "crime-action",
    "priority": 7
  },
  {
    "uid": "ca-archive-movie-1998-rush-hour",
    "category": "crime-action",
    "priority": 8
  },
  {
    "uid": "ca-archive-movie-1995-bad-boys",
    "category": "crime-action",
    "priority": 9
  },
  {
    "uid": "ca-archive-movie-2017-the-hitman-s-bodyguard",
    "category": "crime-action",
    "priority": 10
  },
  {
    "uid": "ca-archive-movie-2003-the-italian-job",
    "category": "crime-action",
    "priority": 11
  },
  {
    "uid": "ca-archive-movie-2006-inside-man",
    "category": "crime-action",
    "priority": 12
  },
  {
    "uid": "ca-archive-movie-2002-catch-me-if-you-can",
    "category": "crime-action",
    "priority": 13
  },
  {
    "uid": "ca-archive-movie-2010-the-town",
    "category": "crime-action",
    "priority": 14
  },
  {
    "uid": "ca-archive-movie-2008-the-bank-job",
    "category": "crime-action",
    "priority": 15
  },
  {
    "uid": "ca-archive-movie-2018-den-of-thieves",
    "category": "crime-action",
    "priority": 16
  },
  {
    "uid": "ca-archive-movie-2008-rocknrolla",
    "category": "crime-action",
    "priority": 17
  },
  {
    "uid": "ca-archive-movie-2001-rush-hour-2",
    "category": "crime-action",
    "priority": 18
  },
  {
    "uid": "ca-archive-movie-2016-war-dogs",
    "category": "crime-action",
    "priority": 19
  },
  {
    "uid": "ca-archive-movie-2013-the-wolf-of-wall-street",
    "category": "crime-action",
    "priority": 20
  },
  {
    "uid": "ca-archive-movie-2018-deadpool-2",
    "category": "crime-action",
    "priority": 21
  },
  {
    "uid": "ca-archive-movie-2020-bad-boys-for-life",
    "category": "crime-action",
    "priority": 22
  },
  {
    "uid": "ca-archive-movie-2007-rush-hour-3",
    "category": "crime-action",
    "priority": 23
  },
  {
    "uid": "ca-archive-movie-2003-bad-boys-ii",
    "category": "crime-action",
    "priority": 24
  },
  {
    "uid": "ca-archive-movie-2024-bad-boys-ride-or-die",
    "category": "crime-action",
    "priority": 25
  },
  {
    "uid": "ca-archive-movie-2013-2-guns",
    "category": "crime-action",
    "priority": 26
  },
  {
    "uid": "ca-archive-movie-2013-pain-gain",
    "category": "crime-action",
    "priority": 27
  },
  {
    "uid": "ca-archive-movie-2010-the-a-team",
    "category": "crime-action",
    "priority": 28
  },
  {
    "uid": "ca-archive-movie-2000-snatch",
    "category": "crime-action",
    "priority": 29
  },
  {
    "uid": "ca-archive-movie-1998-lock-stock-and-two-smoking-barrels",
    "category": "crime-action",
    "priority": 30
  },
  {
    "uid": "ca-archive-movie-2006-crank",
    "category": "crime-action",
    "priority": 31
  },
  {
    "uid": "ca-archive-movie-2016-central-intelligence",
    "category": "crime-action",
    "priority": 32
  },
  {
    "uid": "ca-archive-movie-2013-we-re-the-millers",
    "category": "crime-action",
    "priority": 33
  },
  {
    "uid": "ca-archive-movie-2021-free-guy",
    "category": "crime-action",
    "priority": 34
  },
  {
    "uid": "ca-archive-movie-2013-american-hustle",
    "category": "crime-action",
    "priority": 35
  },
  {
    "uid": "ca-archive-movie-2017-american-made",
    "category": "crime-action",
    "priority": 36
  },
  {
    "uid": "ca-archive-movie-2018-blackkklansman",
    "category": "crime-action",
    "priority": 37
  },
  {
    "uid": "ca-archive-movie-2018-ocean-s-eight",
    "category": "crime-action",
    "priority": 38
  },
  {
    "uid": "ca-archive-movie-2021-red-notice",
    "category": "crime-action",
    "priority": 39
  },
  {
    "uid": "ca-netflix-movie-2020-spenser-confidential",
    "category": "crime-action",
    "priority": 40
  },
  {
    "uid": "ca-archive-movie-2019-knives-out",
    "category": "mystery-dark",
    "priority": 1
  },
  {
    "uid": "ca-archive-movie-2022-glass-onion-a-knives-out-mystery",
    "category": "mystery-dark",
    "priority": 2
  },
  {
    "uid": "ca-archive-movie-2016-the-invisible-guest",
    "category": "mystery-dark",
    "priority": 3
  },
  {
    "uid": "ca-archive-movie-1995-se7en",
    "category": "mystery-dark",
    "priority": 4
  },
  {
    "uid": "ca-archive-movie-2013-prisoners",
    "category": "mystery-dark",
    "priority": 5
  },
  {
    "uid": "ca-archive-movie-2014-gone-girl",
    "category": "mystery-dark",
    "priority": 6
  },
  {
    "uid": "ca-archive-movie-2000-memento",
    "category": "mystery-dark",
    "priority": 7
  },
  {
    "uid": "ca-archive-movie-2010-shutter-island",
    "category": "mystery-dark",
    "priority": 8
  },
  {
    "uid": "ca-archive-movie-2006-the-prestige",
    "category": "mystery-dark",
    "priority": 9
  },
  {
    "uid": "ca-archive-movie-2019-parasite",
    "category": "mystery-dark",
    "priority": 10
  },
  {
    "uid": "ca-popularity-movie-2003-oldboy-community",
    "category": "mystery-dark",
    "priority": 11
  },
  {
    "uid": "ca-archive-movie-2007-zodiac",
    "category": "mystery-dark",
    "priority": 12
  },
  {
    "uid": "ca-archive-movie-1995-the-usual-suspects",
    "category": "mystery-dark",
    "priority": 13
  },
  {
    "uid": "ca-archive-movie-1999-the-sixth-sense",
    "category": "mystery-dark",
    "priority": 14
  },
  {
    "uid": "ca-archive-movie-2017-get-out",
    "category": "mystery-dark",
    "priority": 15
  },
  {
    "uid": "ca-archive-movie-2014-nightcrawler",
    "category": "mystery-dark",
    "priority": 16
  },
  {
    "uid": "ca-archive-movie-2013-coherence",
    "category": "mystery-dark",
    "priority": 17
  },
  {
    "uid": "ca-archive-movie-1997-the-game",
    "category": "mystery-dark",
    "priority": 18
  },
  {
    "uid": "ca-archive-movie-2009-triangle",
    "category": "mystery-dark",
    "priority": 19
  },
  {
    "uid": "ca-archive-movie-2003-identity",
    "category": "mystery-dark",
    "priority": 20
  },
  {
    "uid": "ca-archive-movie-2001-the-others",
    "category": "mystery-dark",
    "priority": 21
  },
  {
    "uid": "ca-archive-movie-2010-black-swan",
    "category": "mystery-dark",
    "priority": 22
  },
  {
    "uid": "ca-archive-movie-2004-the-machinist",
    "category": "mystery-dark",
    "priority": 23
  },
  {
    "uid": "ca-archive-movie-2018-searching",
    "category": "mystery-dark",
    "priority": 24
  },
  {
    "uid": "ca-archive-movie-2018-a-simple-favor",
    "category": "mystery-dark",
    "priority": 25
  },
  {
    "uid": "ca-archive-movie-2019-ready-or-not",
    "category": "mystery-dark",
    "priority": 26
  },
  {
    "uid": "ca-archive-movie-2022-the-menu",
    "category": "mystery-dark",
    "priority": 27
  },
  {
    "uid": "ca-netflix-movie-2019-murder-mystery",
    "category": "mystery-dark",
    "priority": 28
  },
  {
    "uid": "ca-archive-movie-2020-palm-springs",
    "category": "mystery-dark",
    "priority": 29
  },
  {
    "uid": "ca-popularity-movie-2014-wild-tales-community",
    "category": "mystery-dark",
    "priority": 30
  },
  {
    "uid": "ca-popularity-movie-2012-the-body-community",
    "category": "mystery-dark",
    "priority": 31
  },
  {
    "uid": "ca-popularity-movie-2000-nine-queens-community",
    "category": "mystery-dark",
    "priority": 32
  },
  {
    "uid": "ca-archive-movie-2023-anatomy-of-a-fall",
    "category": "mystery-dark",
    "priority": 33
  },
  {
    "uid": "ca-archive-movie-2015-the-hateful-eight",
    "category": "mystery-dark",
    "priority": 34
  },
  {
    "uid": "ca-popularity-movie-2008-the-chaser-community",
    "category": "mystery-dark",
    "priority": 35
  },
  {
    "uid": "ca-archive-movie-2013-now-you-see-me",
    "category": "mystery-dark",
    "priority": 36
  },
  {
    "uid": "ca-archive-movie-2020-i-care-a-lot",
    "category": "mystery-dark",
    "priority": 37
  },
  {
    "uid": "ca-popularity-movie-2017-forgotten-community",
    "category": "mystery-dark",
    "priority": 38
  },
  {
    "uid": "ca-popularity-movie-2007-timecrimes-community",
    "category": "mystery-dark",
    "priority": 39
  },
  {
    "uid": "ca-archive-movie-2015-the-gift",
    "category": "mystery-dark",
    "priority": 40
  }
];
