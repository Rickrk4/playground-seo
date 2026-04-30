/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run "npm run dev" in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run "npm run deploy" to publish your worker
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */
/*
export default {
  async fetch(request, env, ctx) {
    // You can view your logs in the Observability dashboard
    console.info({ message: 'Hello World Worker received a request!' }); 
    return new Response('Hello World!');
  }
};
*/




addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request));
});
/*
async function generateTextVersion(request) {
  const response = await fetch(request);
  let text = '';
  const rewriter = new HTMLRewriter()
  .on('script, style, nav, footer, .ads', { 
    element: (e) => { e.remove(); }
  })
    .on('h1, h2, h3, p, li, article, main', {
      text(t) { text += t.text; if (t.lastInTextNode) text += '\n'; }
    });
  const transformed = rewriter.transform(response);
  await transformed.text(); 
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}
*/
async function handleRequest(request, env, ctx) {
  // URL del dominio che vuoi intercettare (es. "esempio.com")
  const TARGET_DOMAIN = "esempio.com";
  const url = new URL(request.url);
  const AI_BOTS_REGEX = /(GPTBot|ClaudeBot|anthropic-ai|Claude-Web|PerplexityBot|Google-Extended|CCBot|Bytespider|Amazonbot|Applebot-Extended|Meta-ExternalAgent|cohere-ai|Diffbot)/i;
  const ua = request.headers.get('User-Agent') || '';
  const bm = request.cf?.botManagement;

  /*
  const isAIBot = AI_BOTS_REGEX.test(ua) || (bm?.verifiedBot && bm?.corporateProxy === false && ['ai-crawler', 'ai-assistant'].includes(bm?.category));
  // BOT
  if (isAIBot|| (url.searchParams.has("debug") && url.searchParams.get("debug") === "llm")) {


    return await generateTextVersion(request);

  }
  */

  const keyword = extractKeywordFromURL(url);
  console.log(keyword);

  
  const classification = classifyRequest(request);
  console.log(JSON.stringify({
      cluster: classification.cluster,
      ua: classification.signals.userAgent.slice(0, 100),
      url: request.url,
    }));

    if (classification.shouldServeMarkdown || (url.searchParams.has("debug") && url.searchParams.get("debug") === "llm")) {
      return generateTextVersion(request);
    }

  // Human
  //return new Response('Hello World!'); //Just for test
  return fetch(request);
}


function extractKeywordFromURL(url) {
  try {
    const path = new URL(url).pathname; // Es. "/blog/creatina-fa-male"
    // Rimuovi "/blog/" o altre parti non rilevanti
    const cleanPath = path.replace(/^\/blog\//, "");
    // Sostituisci "-" con spazi e pulisci
    const keyword = cleanPath
      .replace(/\//g, " ")  // Sostituisci "/" con spazio
      .replace(/-/g, " ")   // Sostituisci "-" con spazio
      .trim();
    return keyword;
  } catch (error) {
    console.error("Errore nell'estrazione della keyword:", error);
    return "pagina"; // Fallback
  }
}



/** Detect Bot */

// =====================================================================
// CLASSIFICAZIONE DEL CLIENT
// =====================================================================
// La classificazione bot vs umano non è binaria. Diversi client si
// posizionano in zone grigie: scraper camuffati da browser, RSS reader,
// link checker di Slack/Discord, headless browser, tool di monitoring.
//
// Strategia: classifichiamo il client in 5 CLUSTER ordinati per
// priorità decrescente di confidenza. Il primo che matcha vince.
//
// Cluster 1: AI_CRAWLER_VERIFIED  → Markdown (sicuri al 100%)
// Cluster 2: AI_CRAWLER_DECLARED  → Markdown (UA dichiara AI bot)
// Cluster 3: GENERIC_BOT          → Markdown (UA o pattern bot generici)
// Cluster 4: HEADLESS_OR_SCRIPT   → Markdown (mancano header browser)
// Cluster 5: HUMAN_BROWSER        → HTML originale (default sicuro)
// =====================================================================

// Lista regex di crawler AI dichiarati (User-Agent ufficiali)
const AI_BOTS_DECLARED = /(GPTBot|ClaudeBot|anthropic-ai|Claude-Web|PerplexityBot|Google-Extended|CCBot|Bytespider|Amazonbot|Applebot-Extended|Meta-ExternalAgent|cohere-ai|Diffbot|FacebookBot|ChatGPT-User|OAI-SearchBot|YouBot|DuckAssistBot)/i;

// Pattern generici di bot/crawler/scraper (case-insensitive)
const GENERIC_BOT_PATTERN = /(bot|crawler|spider|scraper|fetch|curl|wget|python-requests|axios|node-fetch|httpx|java\/|go-http|libwww|okhttp)/i;

// Browser noti (per identificare lato umano)
const BROWSER_PATTERN = /(Mozilla|Chrome|Safari|Firefox|Edge|Opera)/i;
function classifyRequest(request) {
  const headers = request.headers;
  const ua = headers.get('User-Agent') || '';
  const cf = request.cf || {};

  // --- Estrazione segnali dagli header ---
  const signals = {
    userAgent: ua,
    hasAcceptLanguage: !!headers.get('Accept-Language'),
    hasSecFetch: !!headers.get('Sec-Fetch-Mode'),    // solo browser moderni
    hasSecChUa: !!headers.get('Sec-Ch-Ua'),          // solo Chromium
    hasCookie: !!headers.get('Cookie'),
    acceptIncludesHtml: (headers.get('Accept') || '').includes('text/html'),
    // Cloudflare: campi disponibili anche su piano Free
    cfVerifiedBot: cf.verifiedBot === true,
    cfVerifiedBotCategory: cf.verifiedBotCategory || '',
  };

  // --- CLUSTER 1: AI_CRAWLER_VERIFIED_CF ---
  // Lista mantenuta da Cloudflare e aggiornata automaticamente.
  if (signals.cfVerifiedBot) {
    const aiCategoryRegex = /(AI Crawler|AI Assistant|Search Engine Crawler|Archiver|Academic Research)/i;
    if (aiCategoryRegex.test(signals.cfVerifiedBotCategory)) {
      return { cluster: 'AI_CRAWLER_VERIFIED_CF', shouldServeMarkdown: true, signals };
    }
    // Bot verificato ma in altra categoria (monitoring, security): HTML normale
    return { cluster: 'VERIFIED_NON_AI_BOT', shouldServeMarkdown: false, signals };
  }

  // --- CLUSTER 2: AI_CRAWLER_DECLARED ---
  // Lo User-Agent dichiara un crawler AI noto.
  // Fallback principale per bot non ancora verificati da Cloudflare.
  if (AI_BOTS_DECLARED.test(ua)) {
    return { cluster: 'AI_CRAWLER_DECLARED', shouldServeMarkdown: true, signals };
  }

  // --- CLUSTER 3: GENERIC_BOT ---
  // UA con pattern tipici di bot/scraper/script (curl, python, etc.)
  if (GENERIC_BOT_PATTERN.test(ua) && !BROWSER_PATTERN.test(ua)) {
    return { cluster: 'GENERIC_BOT', shouldServeMarkdown: true, signals };
  }

  // --- CLUSTER 4: HEADLESS_OR_SCRIPT ---
  // UA si dichiara browser ma mancano header tipici di un browser reale.
  const missingBrowserSignals = [
    !signals.hasSecFetch,
    !signals.hasAcceptLanguage,
    !signals.acceptIncludesHtml,
  ].filter(Boolean).length;

  if (missingBrowserSignals >= 2) {
    return { cluster: 'HEADLESS_OR_SCRIPT', shouldServeMarkdown: true, signals };
  }

  // --- CLUSTER 5: HUMAN_BROWSER ---
  return { cluster: 'HUMAN_BROWSER', shouldServeMarkdown: false, signals };
}

// Elementi da scartare completamente (con tutto il loro contenuto)
const SKIP_SELECTORS = [
  'script', 'style', 'noscript', 'iframe', 'svg', 'form', 'button',
  'nav', 'footer', 'header', 'aside',
  '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
  '[aria-hidden="true"]',
  '.cookie-banner', '.cookies', '.cookie-consent', '.gdpr',
  '.menu', '.navigation', '.breadcrumb', '.breadcrumbs',
  '.sidebar', '.advertisement', '.ads', '.social-share'
].join(', ');

async function generateTextVersion(request) {
  const response = await fetch(request);
  const ct = response.headers.get('content-type') || '';
  if (!response.ok || !ct.includes('text/html')) return response;

  const meta = {
    title: '',
    url: request.url,
    description: '',
    keywords: '',
    lastModified: response.headers.get('last-modified') || new Date().toUTCString(),
  };

  let body = '';
  const listStack = [];
  const olCounter= [];

  const rewriter = new HTMLRewriter()
    // Rimuove tutto ciò che non è contenuto
    .on(SKIP_SELECTORS, { element(e) { e.remove(); } })

    // --- Estrazione metadati ---
    .on('title', { text(t) { meta.title += t.text; } })
    .on('meta', {
      element(e) {
        const key = e.getAttribute('name') || e.getAttribute('property') || '';
        const content = e.getAttribute('content') || '';
        if (!content) return;
        if (key === 'description' || key === 'og:description') {
          meta.description = meta.description || content;
        } else if (key === 'keywords') {
          meta.keywords = content;
        } else if (key === 'og:title' && !meta.title) {
          meta.title = content;
        }
      }
    })
    .on('link[rel="canonical"]', {
      element(e) { meta.url = e.getAttribute('href') || meta.url; }
    })

    // --- Blocchi: prefisso all'apertura, suffisso alla chiusura ---
    .on('h1', { element(e) { body += '\n\n# ';      e.onEndTag(() => { body += '\n\n'; }); } })
    .on('h2', { element(e) { body += '\n\n## ';     e.onEndTag(() => { body += '\n\n'; }); } })
    .on('h3', { element(e) { body += '\n\n### ';    e.onEndTag(() => { body += '\n\n'; }); } })
    .on('h4', { element(e) { body += '\n\n#### ';   e.onEndTag(() => { body += '\n\n'; }); } })
    .on('h5', { element(e) { body += '\n\n##### ';  e.onEndTag(() => { body += '\n\n'; }); } })
    .on('h6', { element(e) { body += '\n\n###### '; e.onEndTag(() => { body += '\n\n'; }); } })
    .on('p',  { element(e) { body += '\n\n';        e.onEndTag(() => { body += '\n\n'; }); } })
    .on('br', { element(e) { body += '  \n'; } })
    .on('hr', { element(e) { body += '\n\n---\n\n'; } })
    .on('blockquote', { element(e) { body += '\n\n> '; e.onEndTag(() => { body += '\n\n'; }); } })
    .on('pre', { element(e) { body += '\n\n```\n';  e.onEndTag(() => { body += '\n```\n\n'; }); } })

    // --- Liste ---
    .on('ul', {
      element(e) {
        listStack.push('ul'); body += '\n';
        e.onEndTag(() => { listStack.pop(); body += '\n'; });
      }
    })
    .on('ol', {
      element(e) {
        listStack.push('ol'); olCounter.push(0); body += '\n';
        e.onEndTag(() => { listStack.pop(); olCounter.pop(); body += '\n'; });
      }
    })
    .on('li', {
      element(e) {
        const indent = '  '.repeat(Math.max(0, listStack.length - 1));
        const type = listStack[listStack.length - 1];
        if (type === 'ol') {
          olCounter[olCounter.length - 1]++;
          body += `\n${indent}${olCounter[olCounter.length - 1]}. `;
        } else {
          body += `\n${indent}- `;
        }
      }
    })

    // --- Inline ---
    .on('a', {
      element(e) {
        const href = e.getAttribute('href') || '';
        body += '[';
        e.onEndTag(() => { body += `](${href})`; });
      }
    })
    .on('img', {
      element(e) {
        const alt = e.getAttribute('alt') || '';
        const src = e.getAttribute('src') || '';
        if (src) body += `![${alt}](${src})`;
      }
    })
    .on('strong, b', { element(e) { body += '**'; e.onEndTag(() => { body += '**'; }); } })
    .on('em, i',     { element(e) { body += '*';  e.onEndTag(() => { body += '*';  }); } })
    .on('code',      { element(e) { body += '`';  e.onEndTag(() => { body += '`';  }); } })

    // --- Cattura del testo (un solo handler globale per evitare duplicazioni) ---
    .on('body', {
      text(t) { body += t.text; }
    });

  const transformed = rewriter.transform(response);
  await transformed.text();

  // Pulizia spazi bianchi in eccesso
  body = body
    .replace(/[ \t]+\n/g, '\n')        // spazi prima dei newline
    .replace(/\n{3,}/g, '\n\n')        // max 2 newline consecutivi
    .replace(/\[\s*\]\([^)]*\)/g, '')  // link vuoti
    .trim();

  // Header con metadati strutturati
  const header = `# ${meta.title.trim()}
  url: ${meta.url}
  description: ${meta.description}
  keyword: ${meta.keywords}
  last-modified: ${meta.lastModified}

  `;

    return new Response(header + body, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'X-Robots-Tag': 'noindex',  // evita che Google indicizzi questa versione
      }
    });
}


/**
 * Curl di test:
 * bot 1) curl -s -A "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot" https://www.tuurbo-ecommerce.com/ | head -20
 * bot 2) curl -s -A "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" https://www.tuurbo-ecommerce.com/ | head -20
 * bot 3) curl -s https://www.tuurbo-ecommerce.com/ | head -20
 * bot 4) curl -s -A "python-requests/2.31.0" https://www.tuurbo-ecommerce.com/ | head -20
 * non bot 5) curl -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" https://www.tuurbo-ecommerce.com/ | head -20
 */