/* 買樓管家：本機資料保存模組
   不包含個人財務資料，不連接外部服務。
*/
(() => {
  "use strict";

  const DB_NAME = "home-plan-local";
  const DB_VERSION = 1;
  const STORE_NAME = "documents";
  const STATE_KEY = "main-state";

  let connectionPromise = null;

  function openDatabase() {
    if (connectionPromise) {
      return connectionPromise;
    }

    connectionPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("這個瀏覽器不支援本機資料庫。請使用 Safari。"));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);
      let blocked = false;

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const db = request.result;

        if (blocked) {
          db.close();
          return;
        }

        db.onversionchange = () => {
          db.close();
          connectionPromise = null;
        };

        resolve(db);
      };

      request.onerror = () => {
        reject(
          request.error ||
          new Error("無法開啟本機資料庫。")
        );
      };

      request.onblocked = () => {
        blocked = true;
        reject(
          new Error("請關閉其他買樓管家分頁，再重新開啟。")
        );
      };
    }).catch((error) => {
      connectionPromise = null;
      throw error;
    });

    return connectionPromise;
  }

  async function read() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readonly"
      );

      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(STATE_KEY);
      let result = null;

      request.onsuccess = () => {
        result = request.result ?? null;
      };

      transaction.oncomplete = () => {
        resolve(result);
      };

      transaction.onabort = () => {
        reject(
          transaction.error ||
          request.error ||
          new Error("讀取資料失敗，請重新開啟網頁。")
        );
      };

      transaction.onerror = () => {
        // 讓交易中止，再由 onabort 回報錯誤。
      };
    });
  }

  async function write(state) {
    if (
      !state ||
      typeof state !== "object" ||
      Array.isArray(state)
    ) {
      throw new Error("資料格式不正確，未有儲存。");
    }

    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(
        STORE_NAME,
        "readwrite"
      );

      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(state, STATE_KEY);

      transaction.oncomplete = () => {
        // 只有整筆交易完成，才回報儲存成功。
        resolve();
      };

      transaction.onabort = () => {
        reject(
          transaction.error ||
          request.error ||
          new Error(
            "儲存失敗。請檢查手機儲存空間，暫勿關閉頁面。"
          )
        );
      };

      transaction.onerror = () => {
        // 不把失敗的儲存誤報為成功。
      };
    });
  }

  window.HomeDB = Object.freeze({
    read,
    write
  });
})();
