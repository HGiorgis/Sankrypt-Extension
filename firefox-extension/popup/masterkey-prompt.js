class MasterKeyPrompt {
  constructor() {
    this.isOpen = false;
    this.resolvePromise = null;
    this.rejectPromise = null;
  }

  async show() {
    return new Promise((resolve, reject) => {
      this.resolvePromise = resolve;
      this.rejectPromise = reject;
      this.render();
    });
  }

  render() {
    if (this.isOpen) return;

    this.isOpen = true;

    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'sankrypt-masterkey-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    `;

    // Create prompt
    const prompt = document.createElement('div');
    prompt.className = 'sankrypt-masterkey-prompt';
    prompt.style.cssText = `
      background: white;
      border-radius: 12px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
      width: 90%;
      max-width: 400px;
      max-height: 90vh;
      overflow: auto;
    `;

    prompt.innerHTML = `
      <div class="sankrypt-masterkey-header" style="display: flex; align-items: center; justify-content: space-between; padding: 20px; border-bottom: 1px solid #e5e7eb;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="padding: 8px; background: #dbeafe; border-radius: 50%;">
            <span style="font-size: 18px;">🔒</span>
          </div>
          <h2 style="margin: 0; font-size: 20px; font-weight: 600; color: #111827;">Unlock Your Vault</h2>
        </div>
        <button class="sankrypt-masterkey-close" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #6b7280; padding: 4px; border-radius: 4px; hover:bg-gray-100;">&times;</button>
      </div>

      <form class="sankrypt-masterkey-form" style="padding: 20px;">
        <div style="margin-bottom: 16px;">
          <label style="display: block; font-size: 14px; font-weight: 500; color: #374151; margin-bottom: 8px;">
            Enter Your Master Key
          </label>
          <div style="position: relative;">
            <input type="password" class="sankrypt-masterkey-input" 
                   style="width: 100%; padding: 12px; border: 1px solid #d1d5db; border-radius: 8px; font-size: 16px; box-sizing: border-box;"
                   placeholder="Your master key..." autofocus>
            <button type="button" class="sankrypt-masterkey-toggle" 
                    style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: #6b7280;">
              👁️
            </button>
          </div>
        </div>

        <div class="sankrypt-masterkey-error" style="display: none; background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; padding: 12px; border-radius: 6px; margin-bottom: 16px; font-size: 14px;"></div>

        <div style="background: #dbeafe; padding: 16px; border-radius: 8px; margin-bottom: 20px;">
          <h4 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 600; color: #1e40af;">Security Notice</h4>
          <ul style="margin: 0; padding-left: 16px; font-size: 12px; color: #1e40af; line-height: 1.4;">
            <li>Your master key is never stored on our servers</li>
            <li>It's only kept in your browser's memory temporarily</li>
            <li>All encryption/decryption happens locally</li>
            <li>The key will be cleared when you logout</li>
          </ul>
        </div>

        <div style="display: flex; gap: 12px;">
          <button type="button" class="sankrypt-masterkey-cancel" 
                  style="flex: 1; padding: 12px; border: 1px solid #d1d5db; background: white; color: #374151; border-radius: 8px; cursor: pointer; font-size: 14px; font-weight: 500;">
            Cancel
          </button>
          <button type="submit" class="sankrypt-masterkey-submit" 
                  style="flex: 1; padding: 12px; background: #3b82f6; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 14px; font-weight: 500;">
            Unlock Vault
          </button>
        </div>
      </form>
    `;

    overlay.appendChild(prompt);
    document.body.appendChild(overlay);

    // Add event listeners
    this.setupEventListeners(prompt, overlay);
  }

  setupEventListeners(prompt, overlay) {
    const form = prompt.querySelector('.sankrypt-masterkey-form');
    const input = prompt.querySelector('.sankrypt-masterkey-input');
    const toggleBtn = prompt.querySelector('.sankrypt-masterkey-toggle');
    const cancelBtn = prompt.querySelector('.sankrypt-masterkey-cancel');
    const closeBtn = prompt.querySelector('.sankrypt-masterkey-close');
    const errorDiv = prompt.querySelector('.sankrypt-masterkey-error');

    let isPasswordVisible = false;

    // Toggle password visibility
    toggleBtn.addEventListener('click', () => {
      isPasswordVisible = !isPasswordVisible;
      input.type = isPasswordVisible ? 'text' : 'password';
      toggleBtn.textContent = isPasswordVisible ? '🙈' : '👁️';
    });

    // Form submission
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const masterKey = input.value.trim();
      if (!masterKey) {
        this.showError('Master key is required');
        return;
      }

      this.hideError();
      
      // Disable form
      const submitBtn = prompt.querySelector('.sankrypt-masterkey-submit');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';

      try {
        // Store temporary master key
        await chrome.runtime.sendMessage({
          type: 'SET_TEMPORARY_MASTER_KEY',
          masterKey: masterKey
        });

        this.close();
        this.resolvePromise(masterKey);
      } catch (error) {
        this.showError('Failed to set master key');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock Vault';
      }
    });

    // Cancel button
    cancelBtn.addEventListener('click', () => {
      this.close();
      this.rejectPromise(new Error('Cancelled by user'));
    });

    // Close button
    closeBtn.addEventListener('click', () => {
      this.close();
      this.rejectPromise(new Error('Cancelled by user'));
    });

    // Overlay click
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        this.close();
        this.rejectPromise(new Error('Cancelled by user'));
      }
    });
  }

  showError(message) {
    const errorDiv = document.querySelector('.sankrypt-masterkey-error');
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';
  }

  hideError() {
    const errorDiv = document.querySelector('.sankrypt-masterkey-error');
    errorDiv.style.display = 'none';
  }

  close() {
    this.isOpen = false;
    const overlay = document.querySelector('.sankrypt-masterkey-overlay');
    if (overlay) {
      overlay.remove();
    }
  }
}