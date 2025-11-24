// popup/popup.js
class PopupManager {
  constructor() {
    this.masterKeyPrompt = new MasterKeyPrompt();
    this.init();
  }

  async init() {
    await this.checkAuthStatus();
    this.setupEventListeners();
  }

  // ADD THIS MISSING METHOD
  async sendMessageToBackground(type, data = {}) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type, ...data }, (response) => {
        resolve(response);
      });
    });
  }

  // ADD THIS METHOD TOO
  async sendMessageToTab(tabId, message) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, message, (response) => {
        resolve(response);
      });
    });
  }

  async checkAuthStatus() {
    try {
      const storage = await safeGet(['authToken', 'userData']);
      console.log('Popup - Storage data:', storage);

      if (storage.authToken && storage.userData) {
        this.showVaultView(storage.userData);
      } else {
        this.showLoginView();
      }
    } catch (err) {
      console.error('checkAuthStatus error:', err);
      this.showLoginView();
    }
  }

  showLoginView() {
    this.showView('loginView');
    this.updateStatus('Locked');
  }

  showLoadingView() {
    this.showView('loadingView');
  }

  showVaultView(userData) {
    console.log('Showing vault view with userData:', userData);
    this.showView('vaultView');
    
    if (userData && userData.email) {
      this.updateStatus(`Hello, ${userData.email}`);
    } else {
      this.updateStatus('Vault Unlocked');
    }

    this.loadCredentials();
  }

  showView(viewName) {
    const views = ['loadingView', 'loginView', 'vaultView'];
    views.forEach(view => {
      const element = document.getElementById(view);
      if (element) {
        if (view === viewName) {
          element.classList.remove('hidden');
        } else {
          element.classList.add('hidden');
        }
      }
    });
  }

  updateStatus(message) {
    const statusElement = document.getElementById('status');
    if (statusElement) {
      statusElement.textContent = message;
    }
  }

  async loadCredentials() {
    try {
      const storage = await safeGet(['vaultData', 'userData']);
      const credentialsList = document.getElementById('credentialsList');

      console.log('Loading credentials from storage:', storage);

      if (!credentialsList) {
        console.warn('credentialsList element not found');
        return;
      }

      const vaultData = Array.isArray(storage.vaultData) ? storage.vaultData : [];

      if (vaultData.length === 0) {
        credentialsList.innerHTML = '<div class="empty-state"><div class="empty-icon">🔐</div><p>No credentials found</p><p class="empty-subtext">Click Sync to load vault</p></div>';
        return;
      }

      credentialsList.innerHTML = vaultData.map(cred => {
        const username = cred?.username || cred?.email || 'Unknown';
        const usernameStr = typeof username === 'string' ? username : String(username);
        
        // Check if credential is locked (requires master key or failed decryption)
        const isLocked = !cred.decrypted || 
                        !!cred.requiresMasterKey || 
                        usernameStr.includes('Locked') || 
                        usernameStr.includes('Encrypted') || 
                        usernameStr.includes('Invalid') ||
                        !cred.password;
        
        const displayClass = isLocked ? 'credential-locked' : 'credential-unlocked';
        const statusText = isLocked ? 
          '<div class="credential-status locked">🔒 Locked</div>' : 
          '<div class="credential-status unlocked">🔓 Unlocked</div>';
        
        const url = cred?.url || 'No URL';
        const notes = cred?.notes ? `<div class="credential-notes">${cred.notes}</div>` : '';
        const id = cred?.id || '';

        return `
          <div class="credential-item ${displayClass}" 
               data-username="${this.escapeHtml(usernameStr)}" 
               data-password="${this.escapeHtml(cred.password || '')}" 
               data-id="${this.escapeHtml(String(id))}"
               data-locked="${isLocked}">
            <div class="credential-header">
              <div class="credential-username">${this.escapeHtml(usernameStr)}</div>
              ${statusText}
            </div>
            <div class="credential-url">${this.escapeHtml(url)}</div>
            ${notes}
          </div>
        `;
      }).join('');

      // Add click listeners
      credentialsList.querySelectorAll('.credential-item').forEach(item => {
        item.addEventListener('click', async () => {
          const username = item.dataset.username;
          const password = item.dataset.password;
          const credId = item.dataset.id;
          const isLocked = item.dataset.locked === 'true';

          if (isLocked) {
            await this.unlockAndFillCredential(credId);
          } else {
            this.fillCredential(username, password);
          }
        });
      });
    } catch (error) {
      console.error('loadCredentials error:', error);
      const credentialsList = document.getElementById('credentialsList');
      if (credentialsList) {
        credentialsList.innerHTML = '<div class="empty-state error"><div class="empty-icon">❌</div><p>Failed to load credentials</p></div>';
      }
    }
  }

  // ADD THIS HELPER METHOD
  escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async unlockAndFillCredential(credentialId) {
    try {
      console.log('Unlocking credential:', credentialId);
      
      // Always prompt for master key when credential is locked
      const masterKey = await this.masterKeyPrompt.show();
      if (!masterKey) {
        this.showNotification('Master key required to unlock credential', 'warning');
        return;
      }

      await this.decryptAndFillCredential(credentialId, masterKey);
      
    } catch (promptError) {
      if (promptError?.message !== 'Cancelled by user') {
        this.showNotification('Failed to get master key: ' + (promptError?.message || promptError), 'error');
      }
    }
  }

  async decryptAndFillCredential(credentialId, masterKey = null) {
    try {
      this.showNotification('Decrypting credential...', 'info');

      const response = await this.sendMessageToBackground('DECRYPT_CREDENTIAL', {
        credentialId: credentialId,
        masterKey: masterKey
      });

      console.log('Decrypt response:', response);

      if (response && response.success && response.credential) {
        // Success! Fill the credential
        this.fillCredential(response.credential.username, response.credential.password);
        this.showNotification('Credential unlocked and filled!', 'success');
        
        // Reload credentials to show updated state
        setTimeout(() => {
          this.loadCredentials();
        }, 500);
        
      } else {
        // Decryption failed - likely wrong master key
        const errorMsg = response?.error || 'Decryption failed';
        
        if (errorMsg.includes('Invalid master key') || errorMsg.includes('Decryption failed') || errorMsg.includes('wrong master key')) {
          // Master key is wrong, show error and prompt again
          this.showNotification('Master key is incorrect. Please try again.', 'error');
          
          // Wait a bit then prompt again
          setTimeout(async () => {
            await this.unlockAndFillCredential(credentialId);
          }, 1000);
        } else {
          this.showNotification('Failed to decrypt credential: ' + errorMsg, 'error');
        }
      }
    } catch (error) {
      console.error('decryptAndFillCredential error:', error);
      
      if (error.message.includes('Invalid master key') || error.message.includes('Decryption failed')) {
        this.showNotification('Master key is incorrect. Please try again.', 'error');
        setTimeout(async () => {
          await this.unlockAndFillCredential(credentialId);
        }, 1000);
      } else {
        this.showNotification('Decryption failed: ' + (error?.message || error), 'error');
      }
    }
  }

  async handleSyncWithMasterKey() {
    try {
      this.showLoadingView();
      
      // Check if we have a valid master key by testing with current credentials
      const storage = await safeGet(['vaultData', 'userData']);
      const hasCredentials = storage.vaultData && storage.vaultData.length > 0;
      
      let masterKey = null;
      
      if (hasCredentials) {
        // We have credentials, need master key to decrypt them
        try {
          masterKey = await this.masterKeyPrompt.show();
          if (!masterKey) {
            this.showNotification('Sync cancelled - master key required', 'warning');
            const userStorage = await safeGet(['userData']);
            this.showVaultView(userStorage.userData);
            return;
          }
        } catch (promptError) {
          if (promptError?.message !== 'Cancelled by user') {
            this.showNotification('Failed to get master key', 'error');
          }
          const userStorage = await safeGet(['userData']);
          this.showVaultView(userStorage.userData);
          return;
        }
      }

      // Store the master key temporarily for sync
      if (masterKey) {
        await this.sendMessageToBackground('SET_TEMPORARY_MASTER_KEY', { masterKey });
      }

      // Now perform sync
      this.showNotification('Syncing vault...', 'info');
      const syncResponse = await this.sendMessageToBackground('SYNC_VAULT');
      
      console.log('Sync response:', syncResponse);

      if (syncResponse && syncResponse.success) {
        const userStorage = await safeGet(['userData']);
        await this.loadCredentials();
        this.showVaultView(userStorage.userData);
        this.showNotification(`Synced ${syncResponse.count || 0} credentials successfully!`, 'success');
      } else {
        if (syncResponse && syncResponse.requiresReauth) {
          await this.handleLogout();
          this.showNotification('Session expired. Please login again.', 'error');
        } else if (syncResponse && syncResponse.error && 
                  (syncResponse.error.includes('Invalid master key') || 
                  syncResponse.error.includes('Decryption failed') ||
                  syncResponse.error.includes('wrong master key'))) {
          // Sync failed due to wrong master key - re-prompt user
          this.showNotification('Master key is incorrect. Please try again.', 'error');
          
          // Clear any temporary master key that might be stored
          await this.sendMessageToBackground('CLEAR_TEMPORARY_MASTER_KEY');
          
          // Retry sync with new master key after a short delay
          setTimeout(() => {
            this.handleSyncWithMasterKey();
          }, 1500);
        } else {
          this.showNotification('Sync failed: ' + (syncResponse?.error || 'Unknown error'), 'error');
          const userStorage = await safeGet(['userData']);
          this.showVaultView(userStorage.userData);
        }
      }
    } catch (error) {
      console.error('Sync error:', error);
      
      if (error.message.includes('Invalid master key') || 
          error.message.includes('Decryption failed') ||
          error.message.includes('wrong master key')) {
        this.showNotification('Master key is incorrect. Please try again.', 'error');
        
        // Clear any temporary master key
        await this.sendMessageToBackground('CLEAR_TEMPORARY_MASTER_KEY');
        
        // Retry sync with new master key
        setTimeout(() => {
          this.handleSyncWithMasterKey();
        }, 1500);
      } else {
        this.showNotification('Sync error: ' + (error?.message || error), 'error');
        const userStorage = await safeGet(['userData']);
        this.showVaultView(userStorage.userData);
      }
    }
  }

  async fillCredential(username, password = '') {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      if (tab) {
        await this.sendMessageToTab(tab.id, {
          type: 'FILL_CREDENTIAL',
          username: username,
          password: password
        });
        this.showNotification('Credentials sent to page!', 'success');
      } else {
        this.showNotification('No active tab found to fill credential', 'warning');
      }
    } catch (err) {
      console.error('fillCredential error:', err);
      this.showNotification('Failed to send credential to page. Make sure you\'re on a website with login forms.', 'error');
    }
  }

  // Replace all alert-based notifications with this method
  showNotification(message, type = 'info') {
    const container = document.getElementById('notificationContainer');
    if (!container) return;

    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    
    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️',
      info: 'ℹ️'
    };

    notification.innerHTML = `
      <span class="notification-icon">${icons[type] || icons.info}</span>
      <span class="notification-message">${message}</span>
    `;

    container.appendChild(notification);

    // Auto-remove after 4 seconds
    setTimeout(() => {
      notification.classList.add('hiding');
      setTimeout(() => {
        if (notification.parentNode) {
          notification.remove();
        }
      }, 300);
    }, 4000);
  }

  setupEventListeners() {
    const loginBtn = document.getElementById('loginBtn');
    const syncBtn = document.getElementById('syncBtn');
    const addBtn = document.getElementById('addBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const masterKeyInput = document.getElementById('masterKey');
    const emailInput = document.getElementById('email');

    if (loginBtn) loginBtn.addEventListener('click', () => this.handleLogin());
    if (syncBtn) syncBtn.addEventListener('click', () => this.handleSyncWithMasterKey());
    if (addBtn) addBtn.addEventListener('click', () => this.handleAddCredential());
    if (logoutBtn) logoutBtn.addEventListener('click', () => this.handleLogout());

    if (masterKeyInput) {
      masterKeyInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') this.handleLogin();
      });
    }

    if (emailInput) {
      emailInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') this.handleLogin();
      });
    }
  }

  async handleLogin() {
    const emailInput = document.getElementById('email');
    const masterKeyInput = document.getElementById('masterKey');

    const email = emailInput ? emailInput.value.trim() : '';
    const masterKey = masterKeyInput ? masterKeyInput.value : '';

    if (!email || !masterKey) {
      this.showNotification('Please enter both email and master key', 'warning');
      return;
    }

    this.showLoadingView();

    try {
      const response = await this.sendMessageToBackground('AUTHENTICATE', {
        email: email,
        masterKey: masterKey
      });

      console.log('Login response:', response);

      if (response && response.success) {
        if (response.user) {
          this.showVaultView(response.user);
        } else {
          const storage = await safeGet(['userData']);
          this.showVaultView(storage.userData || { email });
        }
        
        // Clear password field
        if (masterKeyInput) masterKeyInput.value = '';
        this.showNotification('Login successful!', 'success');
      } else {
        const errorMsg = response?.error || 'Unknown error occurred';
        this.showNotification('Login failed: ' + errorMsg, 'error');
        this.showLoginView();
      }
    } catch (error) {
      console.error('Login error:', error);
      this.showNotification('Login error: ' + (error?.message || error), 'error');
      this.showLoginView();
    }
  }

  handleAddCredential() {
    chrome.runtime.openOptionsPage();
  }

  async handleLogout() {
    try {
      await this.sendMessageToBackground('LOGOUT');
    } catch (error) {
      console.error('Logout error:', error);
    }
    
    try {
      await chrome.storage.local.remove(['authToken', 'userData', 'vaultData', 'userApiKey']);
    } catch (e) {
      console.warn('Error clearing storage on logout', e);
    }
    
    this.showLoginView();

    const emailInput = document.getElementById('email');
    const masterKeyInput = document.getElementById('masterKey');
    if (emailInput) emailInput.value = '';
    if (masterKeyInput) masterKeyInput.value = '';
  }
}

// Initialize popup manager when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new PopupManager();
});