// popup/utils.js
const safeGet = async (keys) => {
  try {
    return await new Promise((resolve) => {
      chrome.storage.local.get(keys, (result) => {
        resolve(result || {});
      });
    });
  } catch (error) {
    console.error('safeGet error:', error);
    return {};
  }
};

const safeSet = async (items) => {
  try {
    return await new Promise((resolve) => {
      chrome.storage.local.set(items, () => {
        resolve(true);
      });
    });
  } catch (error) {
    console.error('safeSet error:', error);
    return false;
  }
};