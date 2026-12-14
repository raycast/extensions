'use strict';

(function (root) {
  const getPinyinData = () => {
    if (root.PinyinData) return root.PinyinData;
    if (typeof require === 'function') return require('./pinyin-data.js');
    return { getPinyin: () => null };
  };

  const SEPARATOR_RE = /[\s\-_/.:,;!?()[\]{}<>|~`'"@#%^&*+=\\，。、：；！？（）【】《》“”‘’·—…]/;
  const ASCII_ALNUM_RE = /^[a-z0-9]$/;
  const ASCII_ONLY_RE = /^[a-z0-9]+$/;

  /**
   * Pre-tokenize a string once so repeated searches are sub-millisecond.
   * Each token: { idx, raw, lower, py (string[] | null), isSep, isWordStart }
   */
  function prepare(text) {
    const str = text || '';
    const lower = str.toLowerCase();
    const pd = getPinyinData();
    const tokens = [];
    let prevWasSep = true;
    let prevWasLowerAscii = false;

    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const lo = lower[i];
      const py = pd.getPinyin(ch);
      const isSep = !py && SEPARATOR_RE.test(ch);
      const isUpperAscii = ch >= 'A' && ch <= 'Z';
      const isLowerAscii = ch >= 'a' && ch <= 'z';
      const isWordStart = !isSep && (prevWasSep || (isUpperAscii && prevWasLowerAscii) || !!py);

      tokens.push({
        idx: i,
        raw: ch,
        lower: lo,
        py: py, // null or array of lowercase syllables
        isSep,
        isWordStart
      });

      prevWasSep = isSep;
      prevWasLowerAscii = isLowerAscii;
    }

    return { text: str, lower, tokens };
  }

  /**
   * Level 2: Contiguous Pinyin / Mixed-abbreviation match starting at token index `start`.
   * Allows skipping separator characters between tokens (small penalty).
   * For a Chinese token with syllables `py`:
   *   - If matching the remainder of query `q` from `qPos`, any non-empty prefix of a syllable matches.
   *   - Otherwise (more query chars remain), allows:
   *       1. full syllable `s` (e.g. "gu" in "guge")
   *       2. first letter `s[0]` (e.g. "g" in "gg", "gge")
   *       3. 2-letter initial `zh`/`ch`/`sh` when `s` starts with it (e.g. "zhg" for "中国")
   * For a non-Chinese token, matches its single lowercase character.
   */
  function matchPinyinFrom(tokens, start, q) {
    const n = tokens.length;
    const m = q.length;
    // Memoize failed (ti, qi) states to guarantee O(n * m) worst case
    const failed = new Set();

    function dfs(ti, qi, matchedIndices, fullSylCount, sepSkipped) {
      if (qi === m) {
        return { indices: matchedIndices, fullSylCount, sepSkipped };
      }
      if (ti >= n) return null;

      // Skip separators between matched tokens (never before the first matched token)
      let cur = ti;
      let skipped = sepSkipped;
      if (matchedIndices.length > 0) {
        while (cur < n && tokens[cur].isSep) {
          cur++;
          skipped++;
        }
        if (cur >= n) return null;
      }

      const key = (cur << 10) | qi;
      if (failed.has(key)) return null;

      const tok = tokens[cur];
      const rem = m - qi;

      if (tok.py) {
        // Try any non-empty prefix of each syllable (longest first: full syllable -> partial prefix -> initial)
        // so queries like "jiwai" / "jinwai" / "jwai" / "jw" all match "境外" (jing + wai).
        let best = null;
        for (let r = 0; r < tok.py.length; r++) {
          const syl = tok.py[r];
          const slen = syl.length;
          const maxK = Math.min(slen, rem);
          let matchLen = 0;
          while (matchLen < maxK && q[qi + matchLen] === syl[matchLen]) {
            matchLen++;
          }
          if (matchLen === 0) continue;

          // If we matched the entire remaining query on this character
          if (matchLen === rem) {
            const isFull = matchLen === slen ? 1 : 0;
            const res = {
              indices: matchedIndices.concat(tok.idx),
              fullSylCount: fullSylCount + isFull,
              sepSkipped: skipped
            };
            if (!best || res.fullSylCount > best.fullSylCount) best = res;
            if (isFull) return best;
          }

          // Try continuing to next token for every matched prefix length k from matchLen down to 1
          const startK = matchLen === rem ? matchLen - 1 : matchLen;
          for (let k = startK; k >= 1; k--) {
            const isFull = k === slen ? 1 : 0;
            const res = dfs(cur + 1, qi + k, matchedIndices.concat(tok.idx), fullSylCount + isFull, skipped);
            if (res && (!best || res.fullSylCount > best.fullSylCount)) {
              best = res;
            }
          }
        }
        if (best) return best;
      } else if (!tok.isSep) {
        if (tok.lower === q[qi]) {
          const res = dfs(cur + 1, qi + 1, matchedIndices.concat(tok.idx), fullSylCount, skipped);
          if (res) return res;
        }
      }

      failed.add(key);
      return null;
    }

    return dfs(start, 0, [], 0, 0);
  }

  /**
   * Level 3: Non-contiguous acronym / word-initial subsequence fallback.
   * Matches query chars across word-start tokens (Chinese char initials or English word starts).
   */
  function matchAcronymSubsequence(tokens, q) {
    if (q.length < 2) return null;
    const indices = [];
    let qi = 0;
    for (let i = 0; i < tokens.length && qi < q.length; i++) {
      const tok = tokens[i];
      if (!tok.isWordStart) continue;
      if (tok.py) {
        for (let r = 0; r < tok.py.length; r++) {
          if (tok.py[r][0] === q[qi]) {
            indices.push(tok.idx);
            qi++;
            break;
          }
        }
      } else if (tok.lower === q[qi]) {
        indices.push(tok.idx);
        qi++;
      }
    }
    if (qi === q.length) {
      const span = indices[indices.length - 1] - indices[0] + 1;
      return { indices, span };
    }
    return null;
  }

  /**
   * Match a single lowercased query term against a prepared field.
   * Returns { score, indices } or null.
   */
  function matchTerm(prepared, term) {
    if (!term || !prepared.text) return null;

    // Level 1: Direct case-insensitive substring match
    const directPos = prepared.lower.indexOf(term);
    if (directPos !== -1) {
      const indices = [];
      for (let i = 0; i < term.length; i++) indices.push(directPos + i);
      let score = 1000;
      if (directPos === 0) score += 200;
      else if (prepared.tokens[directPos]?.isWordStart) score += 100;
      // Shorter exact-ish titles rank slightly higher
      score += Math.max(0, 60 - directPos);
      if (prepared.lower === term) score += 300;
      return { score, indices };
    }

    // Level 2 & 3 only apply when query term is ASCII alphanumeric (pinyin / initials / mixed)
    if (!ASCII_ONLY_RE.test(term)) return null;

    const tokens = prepared.tokens;
    let bestPinyin = null;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.isSep) continue;
      // Quick first-char filter
      let canStart = false;
      if (tok.py) {
        for (let r = 0; r < tok.py.length; r++) {
          if (tok.py[r][0] === term[0]) {
            canStart = true;
            break;
          }
        }
      } else if (tok.lower === term[0]) {
        canStart = true;
      }
      if (!canStart) continue;

      const hit = matchPinyinFrom(tokens, i, term);
      if (hit) {
        let score = 700 + hit.fullSylCount * 25 - hit.sepSkipped * 15;
        if (i === 0) score += 150;
        else if (tok.isWordStart) score += 75;
        score += Math.max(0, 50 - i);
        if (!bestPinyin || score > bestPinyin.score) {
          bestPinyin = { score, indices: hit.indices };
        }
      }
    }

    if (bestPinyin) return bestPinyin;

    // Level 3: Acronym subsequence across word starts (e.g. "gfy" -> "谷歌翻译", "ghm" -> "GhEdgeModify")
    const acro = matchAcronymSubsequence(tokens, term);
    if (acro) {
      let score = 400 - Math.min(200, acro.span * 5);
      if (acro.indices[0] === 0) score += 60;
      return { score, indices: acro.indices };
    }

    return null;
  }

  /**
   * Prepare a searchable item ({ type: 'tab'|'bookmark', title, url, folderPath, ... }).
   */
  function prepareItem(item) {
    return {
      ...item,
      _title: prepare(item.title || ''),
      _url: prepare(item.url || ''),
      _folder: prepare(item.folderPath || '')
    };
  }

  /**
   * Search prepared items with a query string (supports space-separated multi-terms)
   * and optional scope ('all' | 'tab' | 'bookmark').
   */
  function search(preparedItems, rawQuery, scope) {
    const filterScope = scope || 'all';
    const terms = (rawQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

    if (terms.length === 0) {
      const filtered = preparedItems.filter(it => filterScope === 'all' || it.type === filterScope);
      return filtered.map(it => ({
        item: it,
        score: it.type === 'tab' ? (it.active ? 2000 : 1000) : 500,
        titleIndices: [],
        urlIndices: [],
        folderIndices: []
      }));
    }

    const results = [];

    for (let i = 0; i < preparedItems.length; i++) {
      const it = preparedItems[i];
      if (filterScope !== 'all' && it.type !== filterScope) continue;

      let totalScore = 0;
      const titleSet = new Set();
      const urlSet = new Set();
      const folderSet = new Set();
      let allMatched = true;

      for (let t = 0; t < terms.length; t++) {
        const term = terms[t];
        const mTitle = matchTerm(it._title, term);
        const mFolder = it._folder.text ? matchTerm(it._folder, term) : null;
        const mUrl = matchTerm(it._url, term);

        if (!mTitle && !mFolder && !mUrl) {
          allMatched = false;
          break;
        }

        // Weighted field scoring: Title > Folder > URL
        let bestFieldScore = 0;
        if (mTitle) {
          bestFieldScore = Math.max(bestFieldScore, mTitle.score * 1.4);
          for (const idx of mTitle.indices) titleSet.add(idx);
        }
        if (mFolder) {
          bestFieldScore = Math.max(bestFieldScore, mFolder.score * 0.9);
          for (const idx of mFolder.indices) folderSet.add(idx);
        }
        if (mUrl) {
          bestFieldScore = Math.max(bestFieldScore, mUrl.score * 0.75);
          for (const idx of mUrl.indices) urlSet.add(idx);
        }

        totalScore += bestFieldScore;
      }

      if (!allMatched) continue;

      // Slight priority for currently open tabs over bookmarks when match quality is similar
      if (it.type === 'tab') {
        totalScore += it.currentWindow ? 90 : 50;
      }

      results.push({
        item: it,
        score: totalScore,
        titleIndices: Array.from(titleSet).sort((a, b) => a - b),
        urlIndices: Array.from(urlSet).sort((a, b) => a - b),
        folderIndices: Array.from(folderSet).sort((a, b) => a - b)
      });
    }

    results.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.item.type !== b.item.type) return a.item.type === 'tab' ? -1 : 1;
      return (b.item.lastAccessed || b.item.dateAdded || 0) - (a.item.lastAccessed || a.item.dateAdded || 0);
    });

    return results;
  }

  const api = { prepare, prepareItem, matchTerm, search };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PinyinSearch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
