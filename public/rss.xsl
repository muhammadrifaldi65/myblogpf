<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="id">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS Feed</title>
        <style>
          :root {
            --bg: #faf8f5;
            --surface: #f2eee7;
            --elevated: #ffffff;
            --ink: #191816;
            --ink-2: #57534c;
            --ink-3: #8a8378;
            --line: #e4ddd2;
            --accent: #8c4a2f;
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--ink);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            line-height: 1.65;
            -webkit-font-smoothing: antialiased;
          }
          .wrap {
            max-width: 720px;
            margin: 0 auto;
            padding: 2.5rem 1.25rem 4rem;
          }
          .banner {
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 12px;
            padding: 1rem 1.2rem;
            font-size: 0.9rem;
            color: var(--ink-2);
            margin-bottom: 2rem;
          }
          .banner strong { color: var(--ink); }
          .back {
            display: inline-block;
            font-size: 0.85rem;
            color: var(--accent);
            text-decoration: none;
            margin-bottom: 1.25rem;
          }
          .back:hover { text-decoration: underline; }
          h1 {
            font-family: Georgia, "Times New Roman", serif;
            font-weight: 400;
            font-size: 2.1rem;
            line-height: 1.15;
            margin: 0 0 0.45rem;
          }
          .desc {
            margin: 0 0 2rem;
            color: var(--ink-2);
          }
          .list {
            border-top: 1px solid var(--line);
          }
          .item {
            padding: 1.25rem 0;
            border-bottom: 1px solid var(--line);
          }
          .item h2 {
            font-family: Georgia, "Times New Roman", serif;
            font-weight: 400;
            font-size: 1.35rem;
            line-height: 1.3;
            margin: 0 0 0.3rem;
          }
          .item a {
            color: var(--ink);
            text-decoration: none;
          }
          .item a:hover { color: var(--accent); }
          .item p {
            margin: 0.35rem 0 0;
            font-size: 0.92rem;
            color: var(--ink-2);
          }
          .meta {
            font-size: 0.8rem;
            color: var(--ink-3);
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <a class="back">
            <xsl:attribute name="href"><xsl:value-of select="/rss/channel/link"/></xsl:attribute>
            ← Kembali ke situs
          </a>
          <div class="banner">
            <strong>Ini adalah RSS Feed.</strong> Salin alamat URL di browser ini lalu tempel ke aplikasi pembaca RSS (Feedly, Inoreader, NetNewsWire, dll.) untuk mengikuti tulisan terbaru secara otomatis.
          </div>
          <h1><xsl:value-of select="/rss/channel/title"/></h1>
          <p class="desc"><xsl:value-of select="/rss/channel/description"/></p>
          <div class="list">
            <xsl:for-each select="/rss/channel/item">
              <article class="item">
                <div class="meta"><xsl:value-of select="pubDate"/></div>
                <h2>
                  <a>
                    <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                    <xsl:value-of select="title"/>
                  </a>
                </h2>
                <p><xsl:value-of select="description"/></p>
              </article>
            </xsl:for-each>
          </div>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
