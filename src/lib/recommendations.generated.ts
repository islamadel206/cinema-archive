export type RecommendationCategory = 'game-night' | 'crime-action' | 'mystery-dark';

export interface CuratedRecommendation {
  uid: string;
  category: RecommendationCategory;
  priority: number;
}

// Replaced atomically by the researched recommendation import workflow.
export const curatedRecommendations: CuratedRecommendation[] = [
  {
    "uid": "ca-archive-movie-2016-the-nice-guys",
    "category": "game-night",
    "priority": 1
  },
  {
    "uid": "ca-archive-movie-2018-tag",
    "category": "game-night",
    "priority": 2
  },
  {
    "uid": "ca-archive-movie-2014-22-jump-street",
    "category": "crime-action",
    "priority": 3
  },
  {
    "uid": "ca-archive-movie-2022-bullet-train",
    "category": "crime-action",
    "priority": 4
  },
  {
    "uid": "ca-archive-movie-2019-the-gentlemen",
    "category": "crime-action",
    "priority": 5
  },
  {
    "uid": "ca-archive-movie-2017-the-hitman-s-bodyguard",
    "category": "crime-action",
    "priority": 6
  },
  {
    "uid": "ca-archive-movie-2016-central-intelligence",
    "category": "crime-action",
    "priority": 7
  },
  {
    "uid": "ca-archive-movie-2013-we-re-the-millers",
    "category": "crime-action",
    "priority": 8
  },
  {
    "uid": "ca-archive-movie-2021-free-guy",
    "category": "crime-action",
    "priority": 9
  },
  {
    "uid": "ca-archive-movie-2020-bad-boys-for-life",
    "category": "crime-action",
    "priority": 10
  },
  {
    "uid": "ca-archive-movie-2019-knives-out",
    "category": "mystery-dark",
    "priority": 11
  },
  {
    "uid": "ca-archive-movie-2022-glass-onion-a-knives-out-mystery",
    "category": "mystery-dark",
    "priority": 12
  },
  {
    "uid": "ca-archive-movie-2018-a-simple-favor",
    "category": "mystery-dark",
    "priority": 13
  },
  {
    "uid": "ca-archive-movie-2019-ready-or-not",
    "category": "mystery-dark",
    "priority": 14
  },
  {
    "uid": "ca-archive-movie-2022-the-menu",
    "category": "mystery-dark",
    "priority": 15
  },
  {
    "uid": "ca-netflix-movie-2019-murder-mystery",
    "category": "mystery-dark",
    "priority": 16
  },
  {
    "uid": "ca-archive-movie-2020-palm-springs",
    "category": "mystery-dark",
    "priority": 17
  },
  {
    "uid": "ca-archive-movie-2016-the-invisible-guest",
    "category": "mystery-dark",
    "priority": 18
  },
  {
    "uid": "ca-popularity-movie-2014-wild-tales-community",
    "category": "mystery-dark",
    "priority": 19
  },
  {
    "uid": "ca-archive-movie-2015-the-man-from-u-n-c-l-e",
    "category": "game-night",
    "priority": 20
  },
  {
    "uid": "ca-archive-movie-2022-the-lost-city",
    "category": "game-night",
    "priority": 21
  },
  {
    "uid": "ca-archive-movie-2014-the-grand-budapest-hotel",
    "category": "game-night",
    "priority": 22
  },
  {
    "uid": "ca-archive-movie-2014-kingsman-the-secret-service",
    "category": "crime-action",
    "priority": 23
  },
  {
    "uid": "ca-archive-movie-2017-baby-driver",
    "category": "crime-action",
    "priority": 24
  },
  {
    "uid": "ca-archive-movie-2016-war-dogs",
    "category": "crime-action",
    "priority": 25
  },
  {
    "uid": "ca-archive-movie-2013-the-wolf-of-wall-street",
    "category": "crime-action",
    "priority": 26
  },
  {
    "uid": "ca-archive-movie-2016-deadpool",
    "category": "crime-action",
    "priority": 27
  },
  {
    "uid": "ca-archive-movie-2018-deadpool-2",
    "category": "crime-action",
    "priority": 28
  },
  {
    "uid": "ca-archive-movie-2018-blackkklansman",
    "category": "crime-action",
    "priority": 29
  },
  {
    "uid": "ca-archive-movie-2018-ocean-s-eight",
    "category": "crime-action",
    "priority": 30
  },
  {
    "uid": "ca-archive-movie-2013-american-hustle",
    "category": "crime-action",
    "priority": 31
  },
  {
    "uid": "ca-archive-movie-2017-american-made",
    "category": "crime-action",
    "priority": 32
  },
  {
    "uid": "ca-archive-movie-2021-red-notice",
    "category": "crime-action",
    "priority": 33
  },
  {
    "uid": "ca-netflix-movie-2020-spenser-confidential",
    "category": "crime-action",
    "priority": 34
  },
  {
    "uid": "ca-archive-movie-2019-parasite",
    "category": "mystery-dark",
    "priority": 35
  },
  {
    "uid": "ca-archive-movie-2014-gone-girl",
    "category": "mystery-dark",
    "priority": 36
  },
  {
    "uid": "ca-archive-movie-2017-get-out",
    "category": "mystery-dark",
    "priority": 37
  },
  {
    "uid": "ca-archive-movie-2018-searching",
    "category": "mystery-dark",
    "priority": 38
  },
  {
    "uid": "ca-archive-movie-2013-coherence",
    "category": "mystery-dark",
    "priority": 39
  },
  {
    "uid": "ca-archive-movie-2015-the-gift",
    "category": "mystery-dark",
    "priority": 40
  },
  {
    "uid": "ca-popularity-movie-2012-the-body-community",
    "category": "mystery-dark",
    "priority": 41
  },
  {
    "uid": "ca-popularity-movie-2003-oldboy-community",
    "category": "mystery-dark",
    "priority": 42
  },
  {
    "uid": "ca-popularity-movie-2000-nine-queens-community",
    "category": "mystery-dark",
    "priority": 43
  },
  {
    "uid": "ca-archive-movie-2023-anatomy-of-a-fall",
    "category": "mystery-dark",
    "priority": 44
  },
  {
    "uid": "ca-archive-movie-2015-the-hateful-eight",
    "category": "mystery-dark",
    "priority": 45
  },
  {
    "uid": "ca-archive-movie-2013-prisoners",
    "category": "mystery-dark",
    "priority": 46
  },
  {
    "uid": "ca-archive-movie-2014-nightcrawler",
    "category": "mystery-dark",
    "priority": 47
  },
  {
    "uid": "ca-popularity-movie-2008-the-chaser-community",
    "category": "mystery-dark",
    "priority": 48
  },
  {
    "uid": "ca-archive-movie-2013-now-you-see-me",
    "category": "mystery-dark",
    "priority": 49
  },
  {
    "uid": "ca-archive-movie-2020-i-care-a-lot",
    "category": "mystery-dark",
    "priority": 50
  },
  {
    "uid": "ca-popularity-movie-2017-forgotten-community",
    "category": "mystery-dark",
    "priority": 51
  },
  {
    "uid": "ca-popularity-movie-2007-timecrimes-community",
    "category": "mystery-dark",
    "priority": 52
  }
];
