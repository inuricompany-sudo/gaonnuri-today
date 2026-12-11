    c.remove(key);
    return true;
  } catch (e2) { return false; }
}

function cacheGet_(key) {
  var c = CacheService.getScriptCache(), enc = '';
  try {
    var head0 = c.get(key);
    if (head0) enc = head0;
    else {
      var n = Number(c.get(key + '_n') || 0);
      if (!n) return null;
      var keys = [];
      for (var i = 0; i < n; i++) keys.push(key + '_' + i);
      var got = c.getAll(keys);
      for (var j = 0; j < n; j++) { var part = got[key + '_' + j]; if (!part) return null; enc += part; }
    }
    if (enc.indexOf('gz:') === 0) enc = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(enc.slice(3)))).getDataAsString();
    return JSON.parse(enc);
  } catch (e) { return null; }
}

function people_(refresh) {
  var tStart = Date.now();
  if (!refresh) {
    var hit = cacheGet_('ps_people');
    if (hit) { hit.cache = 'hit'; hit.ms = Date.now() - tStart; return hit; }
  }
  var mothers = [], mgmt = {}, book = {}, workers = pWorkers_();
  var wnames = [], wphone = {};
  for (var wi = 0; wi < workers.length; wi++) {
    var w = workers[wi];
    if (w && w.n) { wnames.push(w.n); wphone[w.n] = w.ph || ''; }
  }
  pMothers_(mothers); pMgmt_(mgmt); pBook_(book);
  var sales = pSales_();

  var by = {}, order = [];
  function key(n, j, ph) {