// content/content.js
class AutoFillManager {
  constructor() {
    this.credentials = [];
    this.isPopupVisible = false;
    this.hasReactApp = false;
    this.formObserver = null;
    this.notificationShown = false;
    this.currentDomain = window.location.hostname;
    this.currentUrl = window.location.href;
    this.autoFillAttempted = false;
    this.init();
  }

  init() {
    console.log('Sankrypt: Content script initialized for', this.currentDomain);
    
    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      console.log('Sankrypt: Received message:', message.type);
      
      if (message.type === 'CREDENTIALS_AVAILABLE') {
        this.credentials = message.credentials || [];
        console.log('Sankrypt: Received credentials:', this.credentials.length);
        this.debugCredentials();
        
        // Check for URL-based auto-fill immediately
        this.checkUrlBasedAutoFill();
        
        if (this.credentials.length > 0 && !this.autoFillAttempted) {
          this.showAutoFillNotification();
        }
      }
      
      if (message.type === 'FILL_CREDENTIAL') {
        this.fillCredentialByUsername(message.username);
      }
      
      // Add response for debugging
      if (message.type === 'DEBUG_CREDENTIALS') {
        this.debugCredentials();
        sendResponse({ credentials: this.credentials });
      }
      
      return true;
    });

    // Add keyboard shortcut
    this.addKeyboardShortcut();
    
    // Request credentials from background on startup
    this.requestCredentials();
    
    // Start form detection
    this.startFormDetection();
  }

  requestCredentials() {
    console.log('Sankrypt: Requesting credentials from background');
    chrome.runtime.sendMessage({ 
      type: 'GET_CREDENTIALS',
      domain: this.currentDomain 
    }, (response) => {
      if (response && response.credentials) {
        this.credentials = response.credentials;
        console.log('Sankrypt: Got credentials via request:', this.credentials.length);
        this.debugCredentials();
        
        // Check for URL-based auto-fill immediately
        this.checkUrlBasedAutoFill();
        
        if (this.credentials.length > 0 && !this.autoFillAttempted) {
          this.showAutoFillNotification();
        }
      }
    });
  }

  // NEW: Check if current URL matches any credential and auto-fill
  checkUrlBasedAutoFill() {
    if (this.autoFillAttempted || this.credentials.length === 0) return;
    
    console.log('Sankrypt: Checking URL-based auto-fill for:', this.currentUrl);
    
    // Find credentials that match the current URL
    const matchingCredentials = this.credentials.filter(cred => {
      if (!cred.url || cred.url === 'No URL') return false;
      
      try {
        const credentialUrl = new URL(cred.url);
        const currentUrl = new URL(this.currentUrl);
        
        // Check if domains match
        if (credentialUrl.hostname === currentUrl.hostname) {
          console.log('Found URL match for:', cred.url);
          return true;
        }
        
        // Check for partial matches (subdomains, paths)
        if (this.currentUrl.includes(credentialUrl.hostname)) {
          console.log('Found partial URL match for:', cred.url);
          return true;
        }
        
        // Check if credential URL is contained in current URL
        if (this.currentUrl.includes(cred.url)) {
          console.log('Found contained URL match for:', cred.url);
          return true;
        }
      } catch (e) {
        // If URL parsing fails, do simple string matching
        if (this.currentUrl.includes(cred.url) || cred.url.includes(this.currentDomain)) {
          console.log('Found string URL match for:', cred.url);
          return true;
        }
      }
      
      return false;
    });
    
    console.log('URL-based matches found:', matchingCredentials.length);
    
    if (matchingCredentials.length > 0) {
      // Use the first matching credential for auto-fill
      const credential = matchingCredentials[0];
      console.log('Attempting URL-based auto-fill with:', credential.username);
      
      // Wait a bit for the page to load, then try to auto-fill
      setTimeout(() => {
        this.attemptAutoFill(credential.username, credential.password, 'url');
      }, 1000);
    }
  }

  // NEW: Enhanced auto-fill method with source tracking
  attemptAutoFill(username, password, source = 'manual') {
    console.log(`Sankrypt: Auto-fill attempt (${source}) for:`, username);
    
    if (!username || !password) {
      console.log('Sankrypt: Invalid credentials for auto-fill');
      return false;
    }

    let filledFields = 0;
    
    // Try multiple detection strategies
    filledFields = this.tryFieldDetection(username, password);
    
    console.log(`Sankrypt: Auto-fill (${source}) result - filled ${filledFields} fields`);
    
    if (filledFields > 0) {
      this.autoFillAttempted = true;
      this.showToast(`Auto-filled ${filledFields} field(s) for ${username}`, 'success');
      return true;
    } else {
      if (source === 'url') {
        // For URL-based auto-fill, don't show manual selection, just log
        console.log('Sankrypt: URL-based auto-fill failed, fields not detected');
      } else {
        console.log('Sankrypt: Auto-fill failed, showing manual selection');
        this.showManualFieldSelection(username, password);
      }
      return false;
    }
  }

  debugCredentials() {
      console.log('=== Sankrypt Debug - Credentials ===');
      console.log('Total credentials:', this.credentials.length);
      console.log('Current domain:', this.currentDomain);
      console.log('Current URL:', this.currentUrl);
      
      const matchingCredentials = this.getMatchingCredentials();
      console.log('URL matching credentials:', matchingCredentials.length);
      
      if (this.credentials.length > 0) {
          this.credentials.forEach((cred, index) => {
              const isUrlMatch = this.doesUrlMatch(cred.url);
              console.log(`Credential ${index + 1}:`, {
                  username: cred.username,
                  password: cred.password ? '***' : 'MISSING',
                  url: cred.url,
                  hasUsername: !!cred.username,
                  hasPassword: !!cred.password,
                  id: cred.id,
                  urlMatch: isUrlMatch ? 'YES' : 'NO'
              });
          });
      } else {
          console.log('No credentials available for this site');
      }
  }

  // NEW: Helper method to check URL matching
  doesUrlMatch(credentialUrl) {
    if (!credentialUrl || credentialUrl === 'No URL') return false;
    
    try {
      const credUrl = new URL(credentialUrl);
      const currentUrl = new URL(this.currentUrl);
      return credUrl.hostname === currentUrl.hostname;
    } catch (e) {
      return this.currentUrl.includes(credentialUrl) || credentialUrl.includes(this.currentDomain);
    }
  }

  detectReactApp() {
    // Check for React-specific markers
    const reactMarkers = [
      document.getElementById('root'),
      document.querySelector('[data-reactroot]'),
      document.querySelector('[data-reactid]'),
      window.React || window.__REACT_DEVTOOLS_GLOBAL_HOOK__
    ];

    this.hasReactApp = reactMarkers.some(marker => marker !== null && marker !== undefined);
    
    if (this.hasReactApp) {
      console.log('Sankrypt: Detected React application, using enhanced form detection');
    }
  }

  startFormDetection() {
    if (this.hasReactApp) {
      // For React apps, use MutationObserver to watch for form creation
      this.setupMutationObserver();
    } else {
      // For traditional apps, check after delay
      setTimeout(() => {
        this.checkForLoginForms();
      }, 2000);
    }
  }

  setupMutationObserver() {
    this.formObserver = new MutationObserver((mutations) => {
      let shouldCheck = false;
      
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              if (node.tagName === 'FORM' || node.tagName === 'INPUT' || 
                  (node.querySelector && node.querySelector('input'))) {
                shouldCheck = true;
                break;
              }
            }
          }
        }
        if (shouldCheck) break;
      }
      
      if (shouldCheck) {
        this.checkForLoginForms();
        
        // Also check for URL-based auto-fill when new forms appear
        if (!this.autoFillAttempted) {
          this.checkUrlBasedAutoFill();
        }
      }
    });

    // Start observing
    this.formObserver.observe(document.body, {
      childList: true,
      subtree: true
    });

    // Initial check with delays for React apps
    setTimeout(() => {
      this.checkForLoginForms();
      if (!this.autoFillAttempted) {
        this.checkUrlBasedAutoFill();
      }
    }, 1000);
    
    setTimeout(() => {
      this.checkForLoginForms();
      if (!this.autoFillAttempted) {
        this.checkUrlBasedAutoFill();
      }
    }, 3000);
  }

  checkForLoginForms() {
      if (this.notificationShown || this.autoFillAttempted) return;
      
      const hasLoginForm = this.hasLoginFormOnPage();
      const matchingCredentials = this.getMatchingCredentials();
      
      if (hasLoginForm && matchingCredentials.length > 0 && !this.notificationShown) {
          console.log('Sankrypt: Login form detected with URL matches, showing notification');
          this.showAutoFillNotification();
          this.notificationShown = true;
      }
      
      return hasLoginForm;
  }

  hasLoginFormOnPage() {
    // Check forms first
    const forms = document.querySelectorAll('form');
    for (const form of forms) {
      const inputs = form.querySelectorAll('input[type="email"], input[type="text"], input[type="password"]');
      if (this.hasLoginFields(inputs)) {
        return true;
      }
    }
    
    // Check for standalone input fields (common in React apps)
    const allInputs = document.querySelectorAll('input[type="email"], input[type="text"], input[type="password"]');
    if (allInputs.length >= 2) {
      return this.hasLoginFields(allInputs);
    }
    
    return false;
  }

  addKeyboardShortcut() {
    document.addEventListener('keydown', (e) => {
      // Ctrl+Shift+L
      if (e.ctrlKey && e.shiftKey && e.key === 'L') {
        e.preventDefault();
        this.showCredentialsPopup();
      }
    });
  }

  hasLoginFields(inputs) {
    let hasUsername = false;
    let hasPassword = false;

    for (const input of inputs) {
      const type = input.type.toLowerCase();
      const name = (input.name || '').toLowerCase();
      const id = (input.id || '').toLowerCase();
      const placeholder = (input.placeholder || '').toLowerCase();
      const ariaLabel = (input.getAttribute('aria-label') || '').toLowerCase();

      // ENHANCED: Username/email field detection with more patterns
      if (type === 'email' || type === 'text') {
        const usernamePatterns = ['email', 'user', 'username', 'login', 'account', 'identifier', 'name', 'uname'];
        const allIdentifiers = [name, id, placeholder, ariaLabel].join(' ');
        
        if (usernamePatterns.some(pattern => allIdentifiers.includes(pattern))) {
          hasUsername = true;
        }
        
        // Check autocomplete
        const autocomplete = (input.getAttribute('autocomplete') || '').toLowerCase();
        if (autocomplete.includes('email') || autocomplete.includes('username')) {
          hasUsername = true;
        }
      }

      // ENHANCED: Password field detection with more patterns
      if (type === 'password') {
        hasPassword = true;
      }
      
      // Early exit if both found
      if (hasUsername && hasPassword) break;
    }

    return hasUsername && hasPassword;
  }

  showAutoFillNotification() {
      if (this.credentials.length === 0 || this.isPopupVisible || this.notificationShown || this.autoFillAttempted) return;

      // Count credentials that match the current URL
      const matchingCredentials = this.getMatchingCredentials();
      const matchCount = matchingCredentials.length;
      
      if (matchCount === 0) return; // Don't show notification if no URL matches

      // Remove any existing notification
      const existingNotification = document.getElementById('sankrypt-auto-fill-notification');
      if (existingNotification) {
          existingNotification.remove();
      }

      const notification = document.createElement('div');
      notification.id = 'sankrypt-auto-fill-notification';
      
      // Customize message based on match count
      let message = '';
      if (matchCount === 1) {
          message = `We found 1 credential for this site`;
      } else {
          message = `We found ${matchCount} credentials for this site`;
      }

      notification.innerHTML = `
        <div class="sankrypt-notification-content">
          <div class="sankrypt-notification-header">
            <span class="sankrypt-logo">🔒</span>
            <span class="sankrypt-title">Sankrypt Auto-fill</span>
            <button class="sankrypt-close">&times;</button>
          </div>
          <div class="sankrypt-notification-body">
            <p>${message}</p>
            <button class="sankrypt-fill-btn">Auto-fill Credentials</button>
            <div class="sankrypt-shortcut">Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>L</kbd> anytime</div>
          </div>
        </div>
      `;

      document.body.appendChild(notification);

      // Add event listeners
      notification.querySelector('.sankrypt-fill-btn').addEventListener('click', () => {
          notification.remove();
          this.showCredentialsPopup();
      });

      notification.querySelector('.sankrypt-close').addEventListener('click', () => {
          notification.remove();
          this.notificationShown = false;
      });

      // Auto-close after 10 seconds
      setTimeout(() => {
          if (document.body.contains(notification)) {
              notification.style.animation = 'sankryptSlideOut 0.3s ease-in';
              setTimeout(() => {
                  if (document.body.contains(notification)) {
                      notification.remove();
                      this.notificationShown = false;
                  }
              }, 300);
          }
      }, 10000);
      
      this.notificationShown = true;
  }

  // NEW: Helper method to get credentials that match current URL
  getMatchingCredentials() {
      return this.credentials.filter(cred => {
          if (!cred.url || cred.url === 'No URL') return false;
          
          try {
              const credentialUrl = new URL(cred.url);
              const currentUrl = new URL(this.currentUrl);
              
              // Check if domains match
              if (credentialUrl.hostname === currentUrl.hostname) {
                  return true;
              }
              
              // Check for partial matches (subdomains, paths)
              if (this.currentUrl.includes(credentialUrl.hostname)) {
                  return true;
              }
              
              // Check if credential URL is contained in current URL
              if (this.currentUrl.includes(cred.url)) {
                  return true;
              }
          } catch (e) {
              // If URL parsing fails, do simple string matching
              if (this.currentUrl.includes(cred.url) || cred.url.includes(this.currentDomain)) {
                  return true;
              }
          }
          
          return false;
      });
  }

  // Also update the showCredentialsPopup to show URL match information
  showCredentialsPopup() {
      if (this.isPopupVisible) return;
      
      // Debug: Check what credentials we have
      this.debugCredentials();
      
      const matchingCredentials = this.getMatchingCredentials();
      const totalCredentials = this.credentials.length;
      
      if (totalCredentials === 0) {
          this.showToast('No credentials found for this site', 'warning');
          return;
      }

      this.isPopupVisible = true;
      
      // Create overlay
      const overlay = document.createElement('div');
      overlay.className = 'sankrypt-popup-overlay';
      overlay.addEventListener('click', () => {
          this.closePopup();
      });

      // Create popup
      const popup = document.createElement('div');
      popup.className = 'sankrypt-popup-container';
      
      let headerText = 'Select Credential';
      if (matchingCredentials.length > 0) {
          headerText += ` (${matchingCredentials.length} match this site)`;
      }
      
      popup.innerHTML = `
        <div class="sankrypt-popup-header">
          <span class="sankrypt-logo">🔒</span>
          <span class="sankrypt-title">${headerText}</span>
        </div>
        <div class="sankrypt-popup-body">
          <p style="margin: 0 0 15px 0; color: #666; font-size: 14px;">
            ${matchingCredentials.length > 0 ? 
              `Found ${matchingCredentials.length} credential${matchingCredentials.length === 1 ? '' : 's'} for this site` : 
              'Choose an account to auto-fill'}
          </p>
          <div class="sankrypt-credentials-list">
            ${this.credentials.map(cred => {
              const isUrlMatch = this.doesUrlMatch(cred.url);
              return `
              <div class="sankrypt-credential-item ${isUrlMatch ? 'sankrypt-url-match-item' : ''}" 
                  data-username="${cred.username || 'Unknown'}" 
                  data-password="${cred.password || ''}"
                  data-url="${cred.url || ''}">
                <div class="sankrypt-credential-username">${cred.username || 'Unknown'}</div>
                <div class="sankrypt-credential-url">${cred.url || 'No URL'}</div>
                ${isUrlMatch ? '<div class="sankrypt-url-match-badge">🔗 This Site</div>' : ''}
              </div>
              `;
            }).join('')}
          </div>
          <button class="sankrypt-cancel-btn">Cancel</button>
        </div>
      `;

      document.body.appendChild(overlay);
      document.body.appendChild(popup);

      // Add event listeners
      popup.querySelectorAll('.sankrypt-credential-item').forEach(item => {
          item.addEventListener('click', () => {
              const username = item.dataset.username;
              const password = item.dataset.password;
              this.autoFillCredentials(username, password);
              this.closePopup();
          });
      });

      popup.querySelector('.sankrypt-cancel-btn').addEventListener('click', () => {
          this.closePopup();
      });
  }

 
  closePopup() {
    const overlay = document.querySelector('.sankrypt-popup-overlay');
    const popup = document.querySelector('.sankrypt-popup-container');
    
    if (overlay) overlay.remove();
    if (popup) popup.remove();
    
    this.isPopupVisible = false;
  }

  autoFillCredentials(username, password) {
    console.log('=== Sankrypt Auto-fill Starting ===');
    console.log('Username:', username);
    console.log('Password:', password ? '***' : 'MISSING');
    console.log('Current URL:', window.location.href);
    
    // Debug the credentials we're trying to use
    const credential = this.credentials.find(cred => cred.username === username);
    console.log('Found credential:', credential);
    
    if (!username || username === 'Unknown' || !password) {
      console.log('Sankrypt: Invalid credentials - username:', username, 'password available:', !!password);
      this.showToast('No valid credentials to fill', 'warning');
      return;
    }

    this.attemptAutoFill(username, password, 'manual');
  }

  tryFieldDetection(username, password) {
    const strategies = [
      () => this.detectByInputNames(username, password),
      () => this.detectByCommonPatterns(username, password),
      () => this.detectByInputTypes(username, password),
      () => this.detectByFormStructure(username, password)
    ];
    
    for (const strategy of strategies) {
      const result = strategy();
      console.log('Detection strategy result:', result);
      if (result > 0) {
        return result;
      }
    }
    
    return 0;
  }

  // Rest of the methods remain the same (detectByInputNames, detectByCommonPatterns, etc.)
  // ... [Keep all the existing detection methods unchanged]

  detectByInputNames(username, password) {
    let filled = 0;
    
    // Common username field names
    const usernameSelectors = [
      'input[name="uname"]',
      'input[name="username"]',
      'input[name="email"]',
      'input[name="user"]',
      'input[name="login"]',
      'input[id="username"]',
      'input[id="email"]',
      'input[id="user"]'
    ];
    
    // Common password field names
    const passwordSelectors = [
      'input[name="pass"]',
      'input[name="password"]',
      'input[name="pwd"]',
      'input[id="password"]',
      'input[id="pass"]'
    ];
    
    // Try username fields
    for (const selector of usernameSelectors) {
      const input = document.querySelector(selector);
      if (input && !input.value && (input.type === 'text' || input.type === 'email')) {
        console.log('Found username field by selector:', selector);
        input.value = username;
        this.triggerEvents(input);
        filled++;
        break;
      }
    }
    
    // Try password fields
    for (const selector of passwordSelectors) {
      const input = document.querySelector(selector);
      if (input && !input.value && input.type === 'password') {
        console.log('Found password field by selector:', selector);
        input.value = password;
        this.triggerEvents(input);
        filled++;
        break;
      }
    }
    
    return filled;
  }

  detectByCommonPatterns(username, password) {
    let filled = 0;
    const inputs = document.querySelectorAll('input');
    
    console.log('Sankrypt: Found', inputs.length, 'input fields for pattern detection');
    
    for (const input of inputs) {
      if (input.value) {
        console.log('Skipping filled field:', input.name, input.type, input.value);
        continue; // Skip already filled fields
      }
      
      const type = input.type.toLowerCase();
      const name = (input.name || '').toLowerCase();
      const id = (input.id || '').toLowerCase();
      const placeholder = (input.placeholder || '').toLowerCase();
      
      console.log('Checking input:', { type, name, id, placeholder });

      // ENHANCED: Username fields with more patterns
      if ((type === 'email' || type === 'text') && 
          (name.includes('email') || name.includes('user') || name.includes('name') || name.includes('login') ||
           id.includes('email') || id.includes('user') || id.includes('name') || id.includes('login') ||
           placeholder.includes('email') || placeholder.includes('user') || placeholder.includes('name'))) {
        console.log('Filling username field:', input.name || input.id);
        input.value = username;
        this.triggerEvents(input);
        filled++;
      }
      
      // ENHANCED: Password fields with more patterns
      if (type === 'password' && 
          (name.includes('password') || name.includes('pass') || name.includes('pwd') ||
           id.includes('password') || id.includes('pass') || id.includes('pwd') ||
           placeholder.includes('password'))) {
        console.log('Filling password field:', input.name || input.id);
        input.value = password;
        this.triggerEvents(input);
        filled++;
      }
    }
    
    return filled;
  }

  detectByInputTypes(username, password) {
    let filled = 0;
    
    // Find first email/text input and first password input
    const usernameInputs = document.querySelectorAll('input[type="email"], input[type="text"]');
    const passwordInputs = document.querySelectorAll('input[type="password"]');
    
    console.log('Found username inputs:', usernameInputs.length, 'password inputs:', passwordInputs.length);
    
    if (usernameInputs.length > 0 && passwordInputs.length > 0) {
      const usernameField = usernameInputs[0];
      const passwordField = passwordInputs[0];
      
      if (!usernameField.value) {
        console.log('Filling first username field by type');
        usernameField.value = username;
        this.triggerEvents(usernameField);
        filled++;
      }
      
      if (!passwordField.value) {
        console.log('Filling first password field by type');
        passwordField.value = password;
        this.triggerEvents(passwordField);
        filled++;
      }
    }
    
    return filled;
  }

  detectByFormStructure(username, password) {
    let filled = 0;
    const forms = document.querySelectorAll('form');
    
    console.log('Found forms:', forms.length);
    
    for (const form of forms) {
      const inputs = Array.from(form.querySelectorAll('input'));
      const textInputs = inputs.filter(input => 
        (input.type === 'text' || input.type === 'email') && !input.value
      );
      const passwordInputs = inputs.filter(input => 
        input.type === 'password' && !input.value
      );
      
      console.log('Form analysis - text inputs:', textInputs.length, 'password inputs:', passwordInputs.length);
      
      if (textInputs.length > 0 && passwordInputs.length > 0) {
        console.log('Filling form fields by structure');
        textInputs[0].value = username;
        this.triggerEvents(textInputs[0]);
        passwordInputs[0].value = password;
        this.triggerEvents(passwordInputs[0]);
        filled = 2;
        break;
      }
    }
    
    return filled;
  }

  triggerEvents(input) {
    const events = ['input', 'change', 'blur', 'focus'];
    events.forEach(eventType => {
      input.dispatchEvent(new Event(eventType, { bubbles: true }));
    });
    
    // Additional event for React apps
    if (this.hasReactApp) {
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 
        'value'
      ).set;
      nativeInputValueSetter.call(input, input.value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  showManualFieldSelection(username, password) {
    const inputs = Array.from(document.querySelectorAll('input'));
    
    console.log('Manual selection - total inputs found:', inputs.length);
    
    if (inputs.length === 0) {
      this.showToast('No input fields found on this page', 'warning');
      return;
    }

    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'sankrypt-popup-overlay';
    overlay.style.zIndex = '10001';

    // Create manual selection popup
    const popup = document.createElement('div');
    popup.className = 'sankrypt-manual-popup';
    popup.innerHTML = `
      <h3>Manual Field Selection</h3>
      <p>Sankrypt couldn't auto-detect the fields. Please select which fields to fill:</p>
      
      <div class="sankrypt-form-group">
        <label>Username/Email Field:</label>
        <select id="sankrypt-username-field">
          <option value="">-- Select username field --</option>
          ${inputs.map((input, index) => `
            <option value="${index}">
              ${this.getInputDescription(input, index)}
            </option>
          `).join('')}
        </select>
      </div>
      
      <div class="sankrypt-form-group">
        <label>Password Field:</label>
        <select id="sankrypt-password-field">
          <option value="">-- Select password field --</option>
          ${inputs.map((input, index) => `
            <option value="${index}">
              ${this.getInputDescription(input, index)}
            </option>
          `).join('')}
        </select>
      </div>
      
      <div class="sankrypt-button-group">
        <button class="sankrypt-primary-btn" id="sankrypt-manual-fill">Fill Selected Fields</button>
        <button class="sankrypt-secondary-btn" id="sankrypt-manual-cancel">Cancel</button>
      </div>
      
      <div class="sankrypt-debug-info">
        <strong>Debug Info:</strong><br>
        Total inputs found: ${inputs.length}<br>
        React app detected: ${this.hasReactApp ? 'Yes' : 'No'}<br>
        Current URL: ${window.location.href}
      </div>
    `;

    document.body.appendChild(overlay);
    document.body.appendChild(popup);

    // Event listeners
    popup.querySelector('#sankrypt-manual-fill').addEventListener('click', () => {
      const usernameIndex = popup.querySelector('#sankrypt-username-field').value;
      const passwordIndex = popup.querySelector('#sankrypt-password-field').value;
      
      if (usernameIndex && passwordIndex) {
        inputs[usernameIndex].value = username;
        this.triggerEvents(inputs[usernameIndex]);
        inputs[passwordIndex].value = password;
        this.triggerEvents(inputs[passwordIndex]);
        this.showToast('Fields filled manually!', 'success');
        this.closeManualPopup();
      } else {
        this.showToast('Please select both fields', 'warning');
      }
    });

    popup.querySelector('#sankrypt-manual-cancel').addEventListener('click', () => {
      this.closeManualPopup();
    });

    overlay.addEventListener('click', () => {
      this.closeManualPopup();
    });
  }

  getInputDescription(input, index) {
    const type = input.type || 'text';
    const name = input.name ? `name="${input.name}"` : '';
    const id = input.id ? `id="${input.id}"` : '';
    const placeholder = input.placeholder ? `placeholder="${input.placeholder}"` : '';
    const hasValue = input.value ? ' - HAS VALUE: ' + input.value : '';
    
    return `Input ${index + 1} (${type}) ${name} ${id} ${placeholder}${hasValue}`.trim();
  }

  closeManualPopup() {
    const overlay = document.querySelector('.sankrypt-popup-overlay');
    const popup = document.querySelector('.sankrypt-manual-popup');
    
    if (overlay) overlay.remove();
    if (popup) popup.remove();
  }

  fillCredentialByUsername(username) {
    const credential = this.credentials.find(cred => cred.username === username);
    if (credential) {
      this.autoFillCredentials(credential.username, credential.password);
    }
  }

  showToast(message, type = 'info') {
    // Remove existing toast
    const existingToast = document.querySelector('.sankrypt-toast');
    if (existingToast) {
      existingToast.remove();
    }

    const toast = document.createElement('div');
    toast.className = `sankrypt-toast sankrypt-toast-${type}`;
    toast.textContent = message;
    
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100px)';
      setTimeout(() => {
        if (document.body.contains(toast)) {
          toast.remove();
        }
      }, 300);
    }, 3000);
  }
}

// Initialize auto-fill manager when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new AutoFillManager();
  });
} else {
  new AutoFillManager();
}