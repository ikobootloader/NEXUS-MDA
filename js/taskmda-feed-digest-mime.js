/** Lecture d'un e-mail (.eml), et recherche d'un e-mail dans un message Outlook (.msg). La bibliothèque `mail` doit être chargée. */
(function (global) {
  'use strict';

  /** Destinataires d'un en-tête : une adresse, un groupe, ou plusieurs. */
  function describePeople(value) {
    return [value].flat().filter(Boolean)
      .map(({ name, address, group }) => (group ? describePeople(group) : name && address ? `${name} <${address}>` : address || name)).filter(Boolean).join(', ');
  }

  const clean = (text) => String(text || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  /** `source` : contenu du fichier, en octets ou en texte. */
  async function parseMail(source, { includeAttachments = false } = {}) {
    const mail = await global.PostalMimeModule.default.parse(source);
    const html = clean(mail.html);
    return {
      title: clean(mail.subject), author: describePeople(mail.from), recipients: describePeople([mail.to, mail.cc].flat()), date: mail.date || '',
      html, text: clean(mail.text) || clean(html && global.TaskMDACoreUtils.htmlToText(html)),
      ...(includeAttachments ? { attachments: (mail.attachments || []).map((attachment) => ({
        filename: String(attachment.filename || 'Pièce jointe'), mimeType: String(attachment.mimeType || 'application/octet-stream'),
        contentId: String(attachment.contentId || ''), content: attachment.content
      })) } : {})
    };
  }

  /** E-mail ordinaire contenu dans un message Outlook ; vide s'il n'y en a pas. */
  function findMail(raw) {
    const start = raw.search(/^(From|Date|Subject|Return-Path|MIME-Version|Content-Type):/im);
    if (start < 0) return '';
    const mail = clean(raw.slice(start));
    return /\n(Content-Type|MIME-Version):/i.test(mail) && mail.includes('\n\n') ? mail : '';
  }

  const findHtml = (raw) => raw.match(/<(?:!doctype )?html[\s\S]*?<\/html>/i)?.[0] || '';

  function readField(raw, name) {
    const value = raw.match(new RegExp(`^${name}\\s*:\\s*([^\\n\\r]+)`, 'im'))?.[1].trim() || '';
    return global.PostalMimeModule.decodeWords(value);
  }

  global.TaskMDAFeedDigestMime = { parseMail, findMail, findHtml, readField };
}(window));
