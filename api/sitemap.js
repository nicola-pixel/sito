'use strict';

/**
 * Sitemap XML dinamica per Google Search Console.
 * Include pagine pubbliche + articoli blog e ricette da Vercel Blob.
 */

var POSTS_PREFIX = 'content/posts/';
var RECIPES_PREFIX = 'content/recipes/';

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(value) {
  var ms = Number(value) || 0;
  if (!ms) return new Date().toISOString().slice(0, 10);
  try {
    return new Date(ms).toISOString().slice(0, 10);
  } catch (e) {
    return new Date().toISOString().slice(0, 10);
  }
}

function getSiteUrl(req) {
  var fromEnv = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  var host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  var proto = (req.headers['x-forwarded-proto'] || 'https').toString().split(',')[0].trim();
  if (host) return proto + '://' + host;
  return 'https://priscillacastellanitarabini.com';
}

function urlEntry(loc, lastmod, changefreq, priority) {
  var xml = '  <url>\n    <loc>' + escapeXml(loc) + '</loc>\n';
  if (lastmod) xml += '    <lastmod>' + escapeXml(lastmod) + '</lastmod>\n';
  if (changefreq) xml += '    <changefreq>' + escapeXml(changefreq) + '</changefreq>\n';
  if (priority) xml += '    <priority>' + escapeXml(priority) + '</priority>\n';
  xml += '  </url>\n';
  return xml;
}

async function listAllBlobs(blob, prefix) {
  var out = [];
  var cursor;
  do {
    var page = await blob.list({ prefix: prefix, cursor: cursor, limit: 1000 });
    out = out.concat(page.blobs || []);
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  return out;
}

async function readJsonUrl(url) {
  try {
    var res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function loadContent() {
  if (!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)) {
    return { posts: [], recipes: [] };
  }
  var blob;
  try {
    blob = require('@vercel/blob');
  } catch (e) {
    return { posts: [], recipes: [] };
  }

  var posts = [];
  var recipes = [];
  var postEntries = await listAllBlobs(blob, POSTS_PREFIX);
  for (var i = 0; i < postEntries.length; i++) {
    var post = await readJsonUrl(postEntries[i].url);
    if (post && post.id) posts.push(post);
  }
  var recipeEntries = await listAllBlobs(blob, RECIPES_PREFIX);
  for (var j = 0; j < recipeEntries.length; j++) {
    var recipe = await readJsonUrl(recipeEntries[j].url);
    if (recipe && recipe.id) recipes.push(recipe);
  }
  return { posts: posts, recipes: recipes };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method not allowed');
    return;
  }

  var siteUrl = getSiteUrl(req);
  var today = new Date().toISOString().slice(0, 10);
  var content = { posts: [], recipes: [] };

  try {
    content = await loadContent();
  } catch (e) {
    content = { posts: [], recipes: [] };
  }

  var xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  xml += urlEntry(siteUrl + '/', today, 'weekly', '1.0');
  xml += urlEntry(siteUrl + '/blog', today, 'weekly', '0.9');
  xml += urlEntry(siteUrl + '/ricette', today, 'weekly', '0.8');

  content.posts.forEach(function (post) {
    var id = String(post.id || '').trim();
    if (!id) return;
    var lastmod = toIsoDate(post.updatedAt || post.createdAt);
    xml += urlEntry(siteUrl + '/blog?id=' + encodeURIComponent(id), lastmod, 'monthly', '0.7');
  });

  content.recipes.forEach(function (recipe) {
    var id = String(recipe.id || '').trim();
    if (!id) return;
    var lastmod = toIsoDate(recipe.updatedAt || recipe.createdAt);
    xml += urlEntry(siteUrl + '/ricetta?id=' + encodeURIComponent(id), lastmod, 'monthly', '0.6');
  });

  xml += '</urlset>\n';

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(xml);
};
