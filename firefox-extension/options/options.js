class OptionsManager {
  constructor() {
    this.currentSection = 'vault';
    this.init();
  }

  async init() {
    await this.checkAuthStatus();
    await this.loadSettings();
    await this.loadVaultData();
    this.setupEventListeners();
    this.setupNavigation();
  }

  async checkAuthStatus() {
    const storage = await this.safeGet(['authToken', 'userData']);
    const userEmail = document.getElementById('userEmail');
    
    if (storage.authToken && storage.userData) {
      userEmail.textContent = storage.userData.email || 'Logged in';
    } else {
      userEmail.textContent = 'Not logged in';
      this.showNotification('Please login in the popup first', 'error');
    }
  }

  async loadSettings() {
    const settings = await this.safeGet([
      'apiUrl',
      'autoDetectForms',
      'showAutoFillButton',
      'keyboardShortcuts',
      'autoLock'
    ]);

    document.getElementById('apiUrl').value = settings.apiUrl || 'https://sankrypt-backend.onrender.com/api';
    document.getElementById('autoDetectForms').checked = settings.autoDetectForms !== false;
    document.getElementById('showAutoFillButton').checked = settings.showAutoFillButton !== false;
    document.getElementById('keyboardShortcuts').checked = settings.keyboardShortcuts !== false;
    document.getElementById('autoLock').value = settings.autoLock || 30;
  }

  async loadVaultData() {
    const storage = await this.safeGet(['vaultData', 'lastSync']);
    this.displayVaultData(storage.vaultData || []);
    
    // Update storage info
    document.getElementById('credentialCount').textContent = storage.vaultData?.length || 0;
    document.getElementById('lastSync').textContent = storage.lastSync ? 
      new Date(storage.lastSync).toLocaleString() : 'Never';
  }

  displayVaultData(credentials) {
    const grid = document.getElementById('credentialsGrid');
    const emptyState = document.getElementById('vaultEmptyState');
    
    if (!credentials || credentials.length === 0) {
      grid.style.display = 'none';
      emptyState.style.display = 'flex';
      return;
    }

    grid.style.display = 'grid';
    emptyState.style.display = 'none';

    grid.innerHTML = credentials.map(cred => {
      // Determine if credential is locked
      const isLocked = cred.requiresMasterKey || !cred.decrypted;
      const statusClass = isLocked ? 'credential-locked' : 'credential-unlocked';
      const statusIcon = isLocked ? '🔒' : '🔓';
      const statusText = isLocked ? 'Locked' : 'Unlocked';

      return `
        <div class="credential-card ${statusClass}" data-id="${cred.id}">
          <div class="card-header">
            <h4 class="credential-title">${this.escapeHtml(cred.username || 'Unknown')}</h4>
            <div class="credential-status">
              <span class="status-icon">${statusIcon}</span>
              <span class="status-text">${statusText}</span>
            </div>
          </div>
          <div class="card-body">
            <p class="credential-url">${this.escapeHtml(cred.url || 'No URL')}</p>
            <p class="credential-notes">${this.escapeHtml(cred.notes || '')}</p>
            <div class="credential-meta">
              <span class="credential-category">${cred.category || 'general'}</span>
              ${cred.last_accessed_at ? 
                `<span class="credential-last-access">Last used: ${new Date(cred.last_accessed_at).toLocaleDateString()}</span>` : 
                ''}
            </div>
          </div>
          <div class="card-actions">
            <button class="btn small secondary edit-credential" data-id="${cred.id}">Edit</button>
            <button class="btn small danger delete-credential" data-id="${cred.id}">Delete</button>
            ${isLocked ? 
              `<button class="btn small primary unlock-credential" data-id="${cred.id}">Unlock</button>` : 
              ''}
          </div>
        </div>
      `;
    }).join('');

    // Add event listeners for the new buttons
    this.setupCredentialCardListeners();
  }

  setupCredentialCardListeners() {
    // Edit buttons
    document.querySelectorAll('.edit-credential').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const credId = btn.dataset.id;
        this.editCredential(credId);
      });
    });

    // Delete buttons
    document.querySelectorAll('.delete-credential').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const credId = btn.dataset.id;
        this.deleteCredential(credId);
      });
    });

    // Unlock buttons
    document.querySelectorAll('.unlock-credential').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const credId = btn.dataset.id;
        this.unlockCredential(credId);
      });
    });

    // Card click for quick fill (if unlocked)
    document.querySelectorAll('.credential-card.credential-unlocked').forEach(card => {
      card.addEventListener('click', (e) => {
        if (!e.target.closest('.card-actions')) {
          const credId = card.dataset.id;
          this.quickFillCredential(credId);
        }
      });
    });
  }

  setupNavigation() {
    // Handle tab navigation
    document.querySelectorAll('.tab-btn').forEach(tab => {
      tab.addEventListener('click', () => {
        const section = tab.dataset.section;
        this.showSection(section);
        
        // Update active tab states
        document.querySelectorAll('.tab-btn').forEach(t => {
          t.classList.remove('active');
        });
        tab.classList.add('active');
      });
    });

    // Handle add credential navigation
    document.getElementById('addNewCredential').addEventListener('click', () => {
      this.showSection('add-credential');
      this.updateActiveTab('add-credential');
    });

    document.getElementById('addFirstCredential').addEventListener('click', () => {
      this.showSection('add-credential');
      this.updateActiveTab('add-credential');
    });

    document.getElementById('cancelAdd').addEventListener('click', () => {
      this.showSection('vault');
      this.updateActiveTab('vault');
    });
  }

  updateActiveTab(sectionName) {
    // Update active tab
    document.querySelectorAll('.tab-btn').forEach(tab => {
      tab.classList.remove('active');
      if (tab.dataset.section === sectionName) {
        tab.classList.add('active');
      }
    });
  }

  showSection(sectionName) {
    // Hide all sections
    document.querySelectorAll('.content-section').forEach(section => {
      section.classList.remove('active');
    });
    
    // Show target section
    const targetSection = document.getElementById(`${sectionName}-section`);
    if (targetSection) {
      targetSection.classList.add('active');
    }
    
    this.currentSection = sectionName;

    // Refresh vault data when showing vault section
    if (sectionName === 'vault') {
      this.loadVaultData();
    }
  }

  setupEventListeners() {
    // Settings
    document.getElementById('saveSettings').addEventListener('click', () => this.saveSettings());
    document.getElementById('resetBtn').addEventListener('click', () => this.resetSettings());
    document.getElementById('syncNow').addEventListener('click', () => this.syncNow());
    document.getElementById('clearData').addEventListener('click', () => this.clearData());
    
    // Credential management
    document.getElementById('saveCredential').addEventListener('click', () => this.saveCredential());
    document.getElementById('refreshVault').addEventListener('click', () => this.refreshVault());
    document.getElementById('togglePassword').addEventListener('click', () => this.togglePasswordVisibility());
    
    // Logout
    document.getElementById('optionsLogout').addEventListener('click', () => this.handleLogout());

    // Listen for messages from popup
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'SHOW_ADD_CREDENTIAL') {
        this.showSection('add-credential');
        this.updateActiveTab('add-credential');
      }
      return true;
    });
  }

  async saveSettings() {
    const settings = {
      apiUrl: document.getElementById('apiUrl').value,
      autoDetectForms: document.getElementById('autoDetectForms').checked,
      showAutoFillButton: document.getElementById('showAutoFillButton').checked,
      keyboardShortcuts: document.getElementById('keyboardShortcuts').checked,
      autoLock: parseInt(document.getElementById('autoLock').value) || 30
    };

    // Validate API URL
    if (!settings.apiUrl) {
      this.showNotification('API URL is required', 'error');
      return;
    }

    try {
      await this.safeSet(settings);
      this.showNotification('Settings saved successfully!', 'success');
    } catch (error) {
      this.showNotification('Failed to save settings: ' + error.message, 'error');
    }
  }

  async resetSettings() {
    if (confirm('Are you sure you want to reset all settings to defaults?')) {
      const defaultSettings = {
        apiUrl: 'https://sankrypt-backend.onrender.com/api',
        autoDetectForms: true,
        showAutoFillButton: true,
        keyboardShortcuts: true,
        autoLock: 30
      };
      
      await this.safeSet(defaultSettings);
      await this.loadSettings();
      this.showNotification('Settings reset to defaults', 'success');
    }
  }

  async saveCredential() {
    const credential = {
      title: document.getElementById('credentialTitle').value,
      url: document.getElementById('credentialUrl').value,
      username: document.getElementById('credentialUsername').value,
      password: document.getElementById('credentialPassword').value,
      category: document.getElementById('credentialCategory').value,
      notes: document.getElementById('credentialNotes').value
    };

    // Basic validation
    if (!credential.url || !credential.username || !credential.password) {
      this.showNotification('Please fill in all required fields', 'error');
      return;
    }

    // Validate URL format
    try {
      new URL(credential.url);
    } catch {
      this.showNotification('Please enter a valid URL', 'error');
      return;
    }

    try {
      this.showNotification('Saving credential...', 'info');
      const response = await this.sendMessageToBackground('SAVE_CREDENTIAL', { credential });
      
      if (response.success) {
        this.showNotification('Credential saved successfully!', 'success');
        this.clearCredentialForm();
        this.showSection('vault');
        this.updateActiveTab('vault');
        await this.loadVaultData();
      } else {
        this.showNotification(`Failed to save credential: ${response.error}`, 'error');
      }
    } catch (error) {
      this.showNotification(`Error saving credential: ${error.message}`, 'error');
    }
  }

  clearCredentialForm() {
    document.getElementById('credentialTitle').value = '';
    document.getElementById('credentialUrl').value = '';
    document.getElementById('credentialUsername').value = '';
    document.getElementById('credentialPassword').value = '';
    document.getElementById('credentialCategory').value = 'email';
    document.getElementById('credentialNotes').value = '';
  }

  togglePasswordVisibility() {
    const passwordInput = document.getElementById('credentialPassword');
    const toggleButton = document.getElementById('togglePassword');
    
    if (passwordInput.type === 'password') {
      passwordInput.type = 'text';
      toggleButton.textContent = '🙈';
    } else {
      passwordInput.type = 'password';
      toggleButton.textContent = '👁️';
    }
  }

  async syncNow() {
    try {
      this.showNotification('Syncing vault...', 'info');
      const response = await this.sendMessageToBackground('SYNC_VAULT');
      
      if (response.success) {
        await this.loadVaultData();
        this.showNotification(`Sync completed! ${response.count} credentials loaded.`, 'success');
      } else {
        this.showNotification(`Sync failed: ${response.error}`, 'error');
      }
    } catch (error) {
      this.showNotification(`Sync error: ${error.message}`, 'error');
    }
  }

  async refreshVault() {
    await this.loadVaultData();
    this.showNotification('Vault refreshed', 'success');
  }

  async clearData() {
    if (confirm('Are you sure you want to clear all local data? This will log you out and remove all cached credentials.')) {
      try {
        await this.safeClear();
        this.showNotification('All data cleared successfully', 'success');
        setTimeout(() => {
          window.close();
        }, 1000);
      } catch (error) {
        this.showNotification('Failed to clear data: ' + error.message, 'error');
      }
    }
  }

  async handleLogout() {
    if (confirm('Are you sure you want to logout?')) {
      try {
        await this.sendMessageToBackground('LOGOUT');
        await this.safeClear();
        this.showNotification('Logged out successfully', 'success');
        setTimeout(() => {
          window.close();
        }, 1000);
      } catch (error) {
        this.showNotification('Logout error: ' + error.message, 'error');
      }
    }
  }

  // Credential actions
  async editCredential(credentialId) {
    this.showNotification('Edit functionality coming soon!', 'info');
    // TODO: Implement edit credential functionality
  }

  async deleteCredential(credentialId) {
    if (confirm('Are you sure you want to delete this credential?')) {
      try {
        const response = await this.sendMessageToBackground('DELETE_CREDENTIAL', { credentialId });
        if (response.success) {
          this.showNotification('Credential deleted successfully', 'success');
          await this.loadVaultData();
        } else {
          this.showNotification('Failed to delete credential: ' + response.error, 'error');
        }
      } catch (error) {
        this.showNotification('Error deleting credential: ' + error.message, 'error');
      }
    }
  }

  async unlockCredential(credentialId) {
    try {
      this.showNotification('Unlocking credential...', 'info');
      const response = await this.sendMessageToBackground('DECRYPT_CREDENTIAL', { credentialId });
      
      if (response.success) {
        this.showNotification('Credential unlocked successfully!', 'success');
        await this.loadVaultData();
      } else {
        this.showNotification('Failed to unlock credential: ' + response.error, 'error');
      }
    } catch (error) {
      this.showNotification('Error unlocking credential: ' + error.message, 'error');
    }
  }

  async quickFillCredential(credentialId) {
    try {
      const response = await this.sendMessageToBackground('GET_CREDENTIAL', { credentialId });
      if (response.success) {
        this.showNotification('Credential ready for filling!', 'success');
        // TODO: Implement auto-fill functionality
      }
    } catch (error) {
      this.showNotification('Error preparing credential: ' + error.message, 'error');
    }
  }

  // Utility methods
  async safeGet(keys) {
    return new Promise((resolve) => {
      chrome.storage.local.get(keys, (result) => {
        resolve(result || {});
      });
    });
  }

  async safeSet(items) {
    return new Promise((resolve) => {
      chrome.storage.local.set(items, () => {
        resolve(true);
      });
    });
  }

  async safeClear() {
    return new Promise((resolve) => {
      chrome.storage.local.clear(() => {
        resolve(true);
      });
    });
  }

  async sendMessageToBackground(type, data = {}) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type, ...data }, (response) => {
        resolve(response || {});
      });
    });
  }

  showNotification(message, type = 'info') {
    // Create notification element if it doesn't exist
    let notificationEl = document.getElementById('globalNotification');
    if (!notificationEl) {
      notificationEl = document.createElement('div');
      notificationEl.id = 'globalNotification';
      notificationEl.className = 'global-notification hidden';
      document.body.appendChild(notificationEl);
    }

    // Set notification content and style
    notificationEl.textContent = message;
    notificationEl.className = `global-notification ${type}`;
    
    // Show notification
    notificationEl.classList.remove('hidden');
    
    // Auto-hide after 4 seconds
    setTimeout(() => {
      notificationEl.classList.add('hiding');
      setTimeout(() => {
        notificationEl.classList.remove('hiding');
        notificationEl.classList.add('hidden');
      }, 300);
    }, 4000);
  }

  escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

// Add global notification styles
const style = document.createElement('style');
style.textContent = `
  .global-notification {
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 16px 20px;
    border-radius: var(--radius-sm);
    font-weight: 600;
    z-index: 1000;
    box-shadow: var(--shadow-lg);
    border: 1px solid;
    max-width: 400px;
    transition: all 0.3s ease;
  }

  .global-notification.success {
    background: #d1fae5;
    color: #065f46;
    border-color: #a7f3d0;
  }

  .global-notification.error {
    background: #fee2e2;
    color: #991b1b;
    border-color: #fecaca;
  }

  .global-notification.info {
    background: #dbeafe;
    color: #1e40af;
    border-color: #93c5fd;
  }

  .global-notification.warning {
    background: #fef3c7;
    color: #92400e;
    border-color: #fcd34d;
  }

  .global-notification.hidden {
    transform: translateX(100%);
    opacity: 0;
  }

  .global-notification.hiding {
    transform: translateX(100%);
    opacity: 0;
  }

  /* Additional credential card styles */
  .credential-status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 12px;
    background: var(--border-light);
  }

  .credential-locked .credential-status {
    background: #fef3c7;
    color: #92400e;
  }

  .credential-unlocked .credential-status {
    background: #d1fae5;
    color: #065f46;
  }

  .credential-meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 12px;
    font-size: 12px;
    color: var(--text-muted);
  }

  .credential-last-access {
    font-size: 11px;
  }
`;
document.head.appendChild(style);

// Initialize options manager
document.addEventListener('DOMContentLoaded', () => {
  new OptionsManager();
});