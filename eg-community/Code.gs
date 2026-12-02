/**
 * J-PORT EGプロファイル＆コミュニティシステム - Code.gs
 */

const SPREADSHEET_ID = '1yf0Nm4OAUHk4yQ6s9fKdY9_xxzheXJLgqrXwqdKEDP0';

// セル1つに入る文字数の上限（50,000）に余裕を持たせた値
const MAX_CELL_CHARS = 49000;
// ドライブ画像をサムネイル化するときに試す長辺サイズ（大きい順）
const THUMBNAIL_SIZES = [800, 650, 500, 400, 300];
// 変換済みドライブ画像のキャッシュ保持時間（秒）
const IMAGE_CACHE_SECONDS = 21600; // 6時間（CacheServiceの上限）

function doGet() {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('J-GROUP EGコミュニティサイト')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getInitialEGData() {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    let sheet = ss.getSheetByName('EGメンバーデータ') || ss.getSheets()[0];

    const range = sheet.getDataRange();
    const values = range.getValues();
    const richTextValues = range.getRichTextValues();

    const userEmail = Session.getActiveUser().getEmail();
    let currentUserName = userEmail ? userEmail.split('@')[0] : 'ゲストユーザー';

    const members = [];

    for (let i = 1; i < values.length; i++) {
      const name = values[i][1];
      if (!name) continue;

      let pdfUrl = '';
      if (values[i][12]) {
        pdfUrl = String(values[i][12]).trim();
      }

      if ((!pdfUrl || !pdfUrl.startsWith('http')) && richTextValues[i] && richTextValues[i][12]) {
        pdfUrl = richTextValues[i][12].getLinkUrl() || '';
      }

      if (pdfUrl && pdfUrl.includes('drive.google.com')) {
        if (pdfUrl.includes('/view')) {
          pdfUrl = pdfUrl.replace('/view', '/preview');
        } else if (!pdfUrl.includes('/preview')) {
          pdfUrl = pdfUrl.split('?')[0] + '/preview';
        }
      } else {
        pdfUrl = '';
      }

      if (userEmail && (values[i][13] === userEmail || userEmail.includes(name))) {
        currentUserName = name;
      }

      members.push({
        id: values[i][0] || 'EMP' + i,
        name: name,
        dept: values[i][2] || '-',
        role: values[i][3] || '-',
        team: values[i][4] || '-',
        blue: values[i][5] || 0,
        green: values[i][6] || 0,
        red: values[i][7] || 0,
        yellow: values[i][8] || 0,
        expressiveness: values[i][9] || '-',
        assertiveness: values[i][10] || '-',
        flexibility: values[i][11] || '-',
        pdfUrl: pdfUrl
      });
    }

    ensureCommunitySheet(ss);

    return {
      members: members,
      departments: [...new Set(members.map(m => m.dept).filter(d => d && d !== '-'))],
      currentUserName: currentUserName
    };
  } catch (e) {
    throw new Error('データ取得エラー: ' + e.toString());
  }
}

function ensureCommunitySheet(ss) {
  let sheet = ss.getSheetByName('EGコミュニティ');
  if (!sheet) {
    sheet = ss.insertSheet('EGコミュニティ');
    sheet.appendRow(['投稿ID', '投稿日時', '投稿者名', 'カテゴリー', '本文', '画像データ', 'いいね数', 'コメントJSON']);
    sheet.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#1a365d').setFontColor('#ffffff');
  }
  return sheet;
}

function addPost(postData) {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ensureCommunitySheet(ss);

    let imageSrc = '';
    if (postData.imageObj && postData.imageObj.data) {
      imageSrc = 'data:' + postData.imageObj.mimeType + ';base64,' + postData.imageObj.data;
      if (imageSrc.length > MAX_CELL_CHARS) {
        return { success: false, error: '画像サイズが大きすぎます。別の画像でお試しください。' };
      }
    }

    const timestamp = Utilities.formatDate(new Date(), 'JST', 'yyyy/MM/dd HH:mm');
    const postId = 'POST-' + Date.now();

    sheet.appendRow([postId, timestamp, postData.author, postData.category, postData.content, imageSrc, 0, '[]']);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

function likePost(postId) {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName('EGコミュニティ');
    if (!sheet) return { success: false };

    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === postId) {
        const currentLikes = Number(data[i][6]) || 0;
        sheet.getRange(i + 1, 7).setValue(currentLikes + 1);
        return { success: true };
      }
    }
    return { success: false };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

function addComment(postId, commentData) {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName('EGコミュニティ');
    if (!sheet) return { success: false };

    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0] === postId) {
        let comments = [];
        try {
          comments = JSON.parse(data[i][7] || '[]');
        } catch (err) {
          comments = [];
        }

        const timestamp = Utilities.formatDate(new Date(), 'JST', 'yyyy/MM/dd HH:mm');
        comments.push({
          author: commentData.author,
          date: timestamp,
          text: commentData.text
        });

        sheet.getRange(i + 1, 8).setValue(JSON.stringify(comments));
        return { success: true };
      }
    }
    return { success: false };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

function getPosts() {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ensureCommunitySheet(ss);

    const values = sheet.getDataRange().getValues();
    if (values.length <= 1) return [];

    const posts = [];
    for (let i = 1; i < values.length; i++) {
      const row = values[i];
      if (!row[0]) continue;

      const rawImg = row[5] ? String(row[5]).trim() : '';
      let imageUrl = '';
      let driveFileId = '';

      if (rawImg.startsWith('data:image')) {
        imageUrl = rawImg;
      } else if (rawImg) {
        driveFileId = extractDriveFileId(rawImg);
        if (driveFileId) {
          // サーバー側でBase64に変換し、端末のCookie/ITP制限に左右されずに表示させる
          imageUrl = getDriveImageAsDataUrl(driveFileId) ||
            'https://drive.google.com/thumbnail?id=' + driveFileId + '&sz=w1000';
        } else if (rawImg.startsWith('http')) {
          imageUrl = rawImg;
        }
      }

      let comments = [];
      try {
        if (row[7] && typeof row[7] === 'string' && row[7].trim().startsWith('[')) {
          comments = JSON.parse(row[7].trim());
        }
      } catch (e) {
        comments = [];
      }

      posts.push({
        id: row[0],
        date: row[1] ? Utilities.formatDate(new Date(row[1]), 'JST', 'yyyy/MM/dd HH:mm') : '',
        author: row[2] || '匿名',
        category: row[3] || '一般',
        content: row[4] || '',
        imageUrl: imageUrl,
        driveFileId: driveFileId,
        likes: Number(row[6]) || 0,
        comments: comments
      });
    }
    return posts.reverse();
  } catch (e) {
    Logger.log('getPostsエラー: ' + e.toString());
    return [];
  }
}

/* =====================================================================
 * 過去のドライブURL画像 → Base64 DataURL 変換
 * ===================================================================== */

/**
 * ドライブのURL（/d/ID/ 形式・id=ID 形式）からファイルIDを取り出す。
 */
function extractDriveFileId(url) {
  const m = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m && m[1] ? m[1] : '';
}

/**
 * ドライブ上の画像を、セル上限（50,000文字）に収まるサイズの
 * Base64 DataURL に変換して返す。失敗した場合は空文字を返す。
 *
 * 1. Drive API のサムネイル（サーバー側で縮小済み）を大きいサイズから順に試す
 * 2. それでもダメなら元ファイルをそのまま変換（小さい画像の場合のみ成功）
 */
function convertDriveImageToDataUrl(fileId) {
  const token = ScriptApp.getOAuthToken();
  const headers = { Authorization: 'Bearer ' + token };

  // 1. サムネイルリンク経由（縮小された画像を取得できる）
  try {
    const metaRes = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) +
        '?fields=thumbnailLink,mimeType&supportsAllDrives=true',
      { headers: headers, muteHttpExceptions: true }
    );
    if (metaRes.getResponseCode() === 200) {
      const meta = JSON.parse(metaRes.getContentText());
      if (meta.thumbnailLink) {
        for (let k = 0; k < THUMBNAIL_SIZES.length; k++) {
          const size = THUMBNAIL_SIZES[k];
          // thumbnailLink の末尾は "=s220" のようなサイズ指定になっている
          const thumbUrl = meta.thumbnailLink.replace(/=s\d+[^&]*$/, '') + '=s' + size;
          const res = UrlFetchApp.fetch(thumbUrl, { headers: headers, muteHttpExceptions: true });
          if (res.getResponseCode() !== 200) continue;
          const blob = res.getBlob();
          const dataUrl = blobToDataUrl(blob);
          if (dataUrl && dataUrl.length <= MAX_CELL_CHARS) return dataUrl;
        }
      }
    }
  } catch (e) {
    Logger.log('サムネイル取得失敗 (' + fileId + '): ' + e.toString());
  }

  // 2. 元ファイルをそのまま変換
  try {
    const blob = DriveApp.getFileById(fileId).getBlob();
    const dataUrl = blobToDataUrl(blob);
    if (dataUrl && dataUrl.length <= MAX_CELL_CHARS) return dataUrl;
  } catch (e) {
    Logger.log('ドライブファイル取得失敗 (' + fileId + '): ' + e.toString());
  }

  return '';
}

function blobToDataUrl(blob) {
  let mimeType = blob.getContentType() || 'image/jpeg';
  if (mimeType.indexOf('image/') !== 0) return '';
  mimeType = mimeType.split(';')[0];
  return 'data:' + mimeType + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/**
 * getPosts() から呼ぶ、キャッシュ付きの変換。
 * 一度変換した画像は CacheService に保存し、毎回ドライブへアクセスしないようにする。
 */
function getDriveImageAsDataUrl(fileId) {
  const cache = CacheService.getScriptCache();
  const key = 'img_' + fileId;
  const chunkCountRaw = cache.get(key);

  if (chunkCountRaw === 'NG') return '';
  if (chunkCountRaw) {
    const n = Number(chunkCountRaw);
    const keys = [];
    for (let c = 0; c < n; c++) keys.push(key + '_' + c);
    const parts = cache.getAll(keys);
    if (Object.keys(parts).length === n) {
      return keys.map(k => parts[k]).join('');
    }
  }

  const dataUrl = convertDriveImageToDataUrl(fileId);
  try {
    if (!dataUrl) {
      cache.put(key, 'NG', 600); // 失敗時は10分間再試行しない
    } else {
      // CacheService は1値あたり100KBまでなので分割して保存
      const CHUNK = 90000;
      const toPut = {};
      let n = 0;
      for (let p = 0; p < dataUrl.length; p += CHUNK) {
        toPut[key + '_' + n] = dataUrl.substring(p, p + CHUNK);
        n++;
      }
      toPut[key] = String(n);
      cache.putAll(toPut, IMAGE_CACHE_SECONDS);
    }
  } catch (e) {
    Logger.log('キャッシュ保存失敗: ' + e.toString());
  }
  return dataUrl;
}

/**
 * 【管理者が一度だけ実行する移行処理】
 * EGコミュニティシートF列に残っている過去のドライブURLを、
 * Base64 DataURL に書き換える。
 *
 * Apps Script エディタで関数「migrateDriveImagesToBase64」を選んで実行してください。
 * 変換前のURLは、同じ行のI列（9列目）にバックアップとして残します。
 * 6分の実行時間制限に達しそうになったら途中で止まるので、もう一度実行すれば続きから処理します。
 */
function migrateDriveImagesToBase64() {
  const startedAt = Date.now();
  const TIME_LIMIT_MS = 5 * 60 * 1000;

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ensureCommunitySheet(ss);
  const values = sheet.getDataRange().getValues();

  if (sheet.getRange(1, 9).getValue() === '') {
    sheet.getRange(1, 9).setValue('旧画像URL(バックアップ)')
      .setFontWeight('bold').setBackground('#1a365d').setFontColor('#ffffff');
  }

  let converted = 0;
  let failed = 0;
  let remaining = 0;

  for (let i = 1; i < values.length; i++) {
    const rawImg = values[i][5] ? String(values[i][5]).trim() : '';
    if (!rawImg || rawImg.startsWith('data:image')) continue;

    const fileId = extractDriveFileId(rawImg);
    if (!fileId) continue;

    if (Date.now() - startedAt > TIME_LIMIT_MS) {
      remaining++;
      continue;
    }

    const dataUrl = convertDriveImageToDataUrl(fileId);
    if (dataUrl) {
      sheet.getRange(i + 1, 9).setValue(rawImg);
      sheet.getRange(i + 1, 6).setValue(dataUrl);
      converted++;
    } else {
      failed++;
      Logger.log('変換できませんでした: 行' + (i + 1) + ' / ' + values[i][0] + ' / ' + rawImg);
    }
  }

  const msg = '変換成功: ' + converted + '件 / 失敗: ' + failed + '件 / 未処理(時間切れ): ' + remaining + '件';
  Logger.log(msg);
  return msg;
}
