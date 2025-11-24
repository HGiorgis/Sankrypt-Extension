class SecureMemory {
  static keys = new Map();
  static timeoutIds = new Map();

  static store(key, value, ttl = 30 * 60 * 1000) {
    this.keys.set(key, value);
    
    const timeoutId = setTimeout(() => {
      this.clear(key);
    }, ttl);
    
    this.timeoutIds.set(key, timeoutId);
  }

  static get(key) {
    return this.keys.get(key) || null;
  }

  static clear(key) {
    const value = this.keys.get(key);
    if (value) {
      this.keys.delete(key);
    }
    
    const timeoutId = this.timeoutIds.get(key);
    if (timeoutId) {
      clearTimeout(timeoutId);
      this.timeoutIds.delete(key);
    }
  }

  static clearAll() {
    this.keys.clear();
    this.timeoutIds.forEach((timeoutId) => {
      clearTimeout(timeoutId);
    });
    this.timeoutIds.clear();
  }
}

// CryptoService that matches your React app
class CryptoService {
  static AUTH_ITERATIONS = 5000;
  static ENCRYPTION_ITERATIONS = 7000;
  static KEY_LENGTH = 256 / 32;
  static SALT_LENGTH = 32;
  static IV_LENGTH = 16;

  static createAuthHash(data) {
    console.log('Creating CryptoJS auth hash for data:', data.substring(0, 10) + '...');
    
    try {
      const hash = CryptoJS.PBKDF2(data, 'secure-auth-salt-v2', {
        keySize: this.KEY_LENGTH,
        iterations: this.AUTH_ITERATIONS,
        hasher: CryptoJS.algo.SHA512
      }).toString(CryptoJS.enc.Hex);
      
      console.log('Generated CryptoJS PBKDF2 hash, length:', hash.length);
      return hash;
    } catch (error) {
      console.error('CryptoJS hash generation failed:', error);
      throw new Error('CryptoJS hash generation failed: ' + error.message);
    }
  }

  static deriveEncryptionKey(masterPassword, email, salt) {
    const userSalt = salt || CryptoJS.SHA512(email + 'secure-encryption-salt-v3').toString().substring(0, 32);
    
    return CryptoJS.PBKDF2(masterPassword, userSalt, {
      keySize: this.KEY_LENGTH,
      iterations: this.ENCRYPTION_ITERATIONS,
      hasher: CryptoJS.algo.SHA512
    });
  }

  static async decryptData(encryptedData, masterPassword, email) {
    try {
      console.log('=== CRYPTOJS DECRYPTION START ===');
      console.log('Encrypted data structure:', encryptedData);
      console.log('Email:', email);
      console.log('Master password length:', masterPassword.length);
      
      // Handle different encrypted data structures
      let data, salt, version;
      
      if (encryptedData.data && encryptedData.salt) {
        // Standard structure: { data: "...", salt: "...", version: "..." }
        data = encryptedData.data;
        salt = encryptedData.salt;
        version = encryptedData.version || '1.0';
      } else if (encryptedData.encrypted_data && encryptedData.encryption_salt) {
        // Alternative structure from vault API
        data = encryptedData.encrypted_data;
        salt = encryptedData.encryption_salt;
        version = encryptedData.version || '1.0';
      } else {
        // Try to use the object directly if it has the right properties
        data = encryptedData.data || encryptedData.encrypted_data;
        salt = encryptedData.salt || encryptedData.encryption_salt;
        version = encryptedData.version || '1.0';
        
        if (!data || !salt) {
          throw new Error(`Invalid encrypted data structure. Available keys: ${Object.keys(encryptedData).join(', ')}`);
        }
      }
      
      console.log('Using data:', data.substring(0, 50) + '...');
      console.log('Using salt:', salt.substring(0, 20) + '...');
      console.log('Version:', version);

      // Derive key using stored salt
      const key = this.deriveEncryptionKey(masterPassword, email, salt);
      console.log('Key derived successfully');

      // Decode Base64
      const combined = CryptoJS.enc.Base64.parse(data);

      // IV occupies first 16 bytes (4 words)
      const ivWords = CryptoJS.lib.WordArray.create(combined.words.slice(0, 4), this.IV_LENGTH);
      const ciphertextWords = CryptoJS.lib.WordArray.create(
        combined.words.slice(4),
        combined.sigBytes - this.IV_LENGTH
      );

      const cipherParams = CryptoJS.lib.CipherParams.create({
        ciphertext: ciphertextWords
      });

      console.log('Starting AES decryption...');

      const decrypted = CryptoJS.AES.decrypt(cipherParams, key, {
        iv: ivWords,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      });

      const plaintext = decrypted.toString(CryptoJS.enc.Utf8);
      
      console.log('Decryption completed, plaintext length:', plaintext ? plaintext.length : 0);
      
      if (!plaintext) {
        console.error('Decryption failed: Empty plaintext - likely wrong master key');
        throw new Error('Invalid master key or corrupted data');
      }

      console.log('Plaintext preview:', plaintext.substring(0, 100) + '...');

      const parsedData = JSON.parse(plaintext);
      
      if (!parsedData.credentials || !Array.isArray(parsedData.credentials)) {
        console.error('Decrypted data structure invalid:', parsedData);
        // Try to handle different data structures
        if (Array.isArray(parsedData)) {
          console.log('Found array directly, using as credentials');
          return parsedData;
        } else if (parsedData.username || parsedData.password) {
          console.log('Found single credential object, wrapping in array');
          return [parsedData];
        } else {
          throw new Error('Decrypted data integrity check failed - no credentials array found');
        }
      }

      console.log('Successfully decrypted credentials:', parsedData.credentials.length);
      return parsedData.credentials;
      
    } catch (error) {
      console.error('CRYPTOJS DECRYPTION FAILED:', error);
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  static isValidEncryptedData(data) {
    if (!data || typeof data !== 'object') return false;
    
    // Check for standard structure
    if (data.data && data.salt) return true;
    
    // Check for vault API structure
    if (data.encrypted_data && data.encryption_salt) return true;
    
    // Check if direct properties exist
    if ((data.data || data.encrypted_data) && (data.salt || data.encryption_salt)) return true;
    
    return false;
  }
}

// Storage utilities
const safeGet = (keys) => {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (result) => {
      resolve(result || {});
    });
  });
};

const safeSet = (items) => {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, () => {
      resolve(true);
    });
  });
};

// Main Background Manager
class BackgroundManager {
  constructor() {
    this.init();
  }

  init() {    
    // Listen for tab updates
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && tab.url) {
        this.detectLoginForms(tabId, tab.url);
      }
    });

    // Handle messages
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep message channel open for async response
    });

    SecureMemory.clearAll();
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      console.log('Background received:', message.type);
      
      switch (message.type) {
        case 'AUTHENTICATE':
          const authResult = await this.authenticate(message.email, message.masterKey);
          sendResponse(authResult);
          break;

        case 'SYNC_VAULT':
          const syncResult = await this.syncVault();
          sendResponse(syncResult);
          break;

        case 'CHECK_MASTER_KEY':
          sendResponse({ 
            hasMasterKey: !!SecureMemory.get('master_key') || !!SecureMemory.get('temp_master_key') 
          });
          break;

        case 'SET_TEMPORARY_MASTER_KEY':
          SecureMemory.store('temp_master_key', message.masterKey);
          sendResponse({ success: true });
          break;

        case 'DECRYPT_CREDENTIAL':
          const storage = await safeGet(['userData']);
          const decryptResult = await this.decryptSingleCredential(
            message.credentialId, 
            message.masterKey,
            storage.userData
          );
          sendResponse(decryptResult);
          break;

        case 'LOGOUT':
          await this.secureLogout();
          sendResponse({ success: true });
          break;

        case 'GET_CREDENTIALS':
          const credsStorage = await safeGet(['vaultData']);
          sendResponse({ credentials: credsStorage.vaultData || [] });
          break;

        case 'DEBUG_VAULT_DATA':
          await this.debugVaultData();
          sendResponse({ success: true });
          break;
        case 'CLEAR_TEMPORARY_MASTER_KEY':
          SecureMemory.clear('temp_master_key');
          sendResponse({ success: true });
          break;
        default:
          sendResponse({ error: 'Unknown message type' });
      }
    } catch (error) {
      console.error('Message handling error:', error);
      sendResponse({ success: false, error: error.message });
    }
  }

  async debugVaultData() {
    try {
      const storage = await safeGet(['vaultData', 'userData']);
      console.log('=== VAULT DATA DEBUG ===');
      console.log('User Data:', storage.userData);
      
      if (storage.vaultData && storage.vaultData.length > 0) {
        console.log('Vault Data Count:', storage.vaultData.length);
        storage.vaultData.forEach((vault, index) => {
          console.log(`=== Vault ${index + 1} ===`);
          console.log('Full vault object:', JSON.stringify(vault, null, 2));
        });
      } else {
        console.log('No vault data found');
      }
      console.log('=== END DEBUG ===');
    } catch (error) {
      console.error('Debug error:', error);
    }
  }

  async authenticate(email, masterKey) {
    try {
      console.log('Attempting authentication for:', email);
      
      const apiUrl = 'https://sankrypt-backend.onrender.com/api';
      
      const authKeyHash = CryptoService.createAuthHash(masterKey + email);
      
      console.log('Sending login request...');
      
      const response = await fetch(`${apiUrl}/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email,
          auth_key_hash: authKeyHash
        })
      });

      console.log('Login response status:', response.status);

      if (response.ok) {
        const data = await response.json();
        console.log('Login successful');
        
        const userData = {
          id: data.user?.id,
          email: data.user?.email || email,
          security_settings: data.user?.security_settings,
          api_key: data.user?.api_key
        };
        
        SecureMemory.store('master_key', masterKey);
        
        await safeSet({
          authToken: data.token,
          userData: userData,
          lastSync: Date.now()
        });

        if (data.user?.api_key) {
          await safeSet({
            userApiKey: data.user.api_key
          });
        }

        await this.syncVault();

        return { success: true, user: userData };
      } else {
        const errorText = await response.text();
        let errorData;
        try {
          errorData = JSON.parse(errorText);
        } catch {
          errorData = { error: 'Unknown error' };
        }
        
        console.error('Login failed:', response.status, errorData);
        return { 
          success: false, 
          error: `Authentication failed: ${errorData.error || response.statusText}` 
        };
      }
    } catch (error) {
      console.error('Authentication error:', error);
      return { 
        success: false, 
        error: error.message.includes('CryptoJS') 
          ? 'Encryption system error. Please try again.'
          : `Network error: ${error.message}`
      };
    }
  }

  async syncVault() {
    try {
      const storage = await safeGet(['authToken', 'userData']);
      
      if (!storage.authToken) {
        return { success: false, error: 'Not authenticated' };
      }

      const apiUrl = 'https://sankrypt-backend.onrender.com/api';
      const headers = {
        'Authorization': `Bearer ${storage.authToken}`,
        'Content-Type': 'application/json'
      };

      if (storage.userData?.api_key) {
        headers['X-API-KEY'] = storage.userData.api_key;
      }

      console.log('Syncing vault...');
      
      // Step 1: Get vault list
      const vaultsResponse = await fetch(`${apiUrl}/vault`, { headers });
      
      if (!vaultsResponse.ok) {
        if (vaultsResponse.status === 401) {
          await this.secureLogout();
          return { 
            success: false, 
            error: 'Authentication expired',
            requiresReauth: true
          };
        }
        return { 
          success: false, 
          error: `Sync failed: ${vaultsResponse.status}` 
        };
      }

      const vaultsData = await vaultsResponse.json();
      const vaults = vaultsData.vaults || [];
      
      console.log('Found vaults:', vaults.length);

      // Step 2: Fetch individual vault items with encrypted data
      const processedVaults = [];
      let decryptionErrors = 0;
      
      for (const vault of vaults) {
        try {
          console.log('Fetching vault item:', vault.id);
          
          // Fetch individual vault item to get encrypted data
          const vaultItemResponse = await fetch(`${apiUrl}/vault/${vault.id}`, { headers });
          
          if (vaultItemResponse.ok) {
            const vaultItemData = await vaultItemResponse.json();
            console.log('Vault item data received for:', vault.id);
            
            // Process the vault item with the actual encrypted data
            const processedVault = await this.processVaultItem(vaultItemData.vault || vaultItemData, storage.userData);
            processedVaults.push(processedVault);
            
            // Count decryption errors
            if (processedVault.requiresMasterKey && processedVault.username.includes('Decryption Failed')) {
              decryptionErrors++;
            }
          } else {
            console.error('Failed to fetch vault item:', vault.id, vaultItemResponse.status);
            processedVaults.push({
              id: vault.id,
              username: 'Error - Failed to load',
              password: '',
              url: 'Error',
              category: vault.category || 'general',
              requiresMasterKey: false,
              error: `Failed to fetch: ${vaultItemResponse.status}`
            });
          }
        } catch (error) {
          console.error('Error fetching vault item:', vault.id, error);
          processedVaults.push({
            id: vault.id,
            username: 'Error - Network issue',
            password: '',
            url: 'Error',
            category: vault.category || 'general',
            requiresMasterKey: false,
            error: error.message
          });
        }
      }
      
      await safeSet({ 
        vaultData: processedVaults,
        lastSync: Date.now()
      });
      
      // Check if we had decryption errors that indicate wrong master key
      if (decryptionErrors > 0 && decryptionErrors === processedVaults.length) {
        // All items failed to decrypt - likely wrong master key
        SecureMemory.clear('temp_master_key');
        return { 
          success: false, 
          error: 'Invalid master key - all items failed to decrypt',
          count: processedVaults.length,
          decryptionErrors: decryptionErrors
        };
      } else if (decryptionErrors > 0) {
        // Some items failed to decrypt
        console.warn(`Partial decryption: ${decryptionErrors}/${processedVaults.length} items failed`);
      }
      
      // Clear temporary master key after successful sync
      SecureMemory.clear('temp_master_key');
      
      console.log('Vault synced successfully, processed items:', processedVaults.length);
      return { 
        success: true, 
        count: processedVaults.length,
        decryptionErrors: decryptionErrors
      };
      
    } catch (error) {
      console.error('Sync error:', error);
      
      // Clear temporary master key on error
      SecureMemory.clear('temp_master_key');
      
      // Check if it's a decryption error
      if (error.message.includes('Invalid master key') || 
          error.message.includes('Decryption failed') ||
          error.message.includes('wrong master key')) {
        return { 
          success: false, 
          error: 'Invalid master key - decryption failed'
        };
      }
      
      return { 
        success: false, 
        error: `Sync error: ${error.message}` 
      };
    }
  }

  async processVaultItem(vaultItem, userData) {
    try {
      console.log('Processing vault item:', vaultItem.id);
      
      // FIX: Check for temporary master key first, then stored master key
      const currentMasterKey = SecureMemory.get('temp_master_key') || SecureMemory.get('master_key');
      
      // Create base credential data with actual encrypted data from the API
      let credentialData = {
        id: vaultItem.id,
        encrypted_data: vaultItem.encrypted_data,
        encryption_salt: vaultItem.encryption_salt,
        data: vaultItem.data,
        salt: vaultItem.salt,
        data_hash: vaultItem.data_hash,
        category: vaultItem.category || 'general',
        created_at: vaultItem.created_at,
        last_accessed_at: vaultItem.last_accessed_at,
        version: vaultItem.version || '1.0',
        requiresMasterKey: true,
        username: 'Locked - Master Key Required',
        password: '',
        url: vaultItem.url || 'No URL',
        notes: '',
        decrypted: false
      };

      // Try to decrypt if we have the master key and valid encrypted data
      if (currentMasterKey && userData && userData.email) {
        try {
          console.log('Attempting to decrypt vault item:', vaultItem.id);
          
          // Try different possible encrypted data structures
          const encryptedData = this.extractEncryptedData(vaultItem);
          
          if (encryptedData) {
            console.log('Found encrypted data structure:', encryptedData);
            const decryptedData = await CryptoService.decryptData(encryptedData, currentMasterKey, userData.email);
            
            if (decryptedData && decryptedData.length > 0) {
              const firstCredential = decryptedData[0];
              credentialData.username = firstCredential.username || firstCredential.email || 'Unknown';
              credentialData.password = firstCredential.password || '';
              credentialData.url = firstCredential.url || vaultItem.url || 'No URL';
              credentialData.notes = firstCredential.notes || '';
              credentialData.title = firstCredential.title || vaultItem.category;
              credentialData.decrypted = true;
              credentialData.requiresMasterKey = false;
              
              console.log('Successfully decrypted credential:', credentialData.username);
            } else {
              throw new Error('Decryption returned empty data');
            }
          } else {
            console.log('No valid encrypted data found in vault item');
            credentialData.username = 'No Encrypted Data Available';
            credentialData.requiresMasterKey = false;
          }
        } catch (decryptError) {
          console.error('Decryption failed for vault', vaultItem.id, decryptError);
          credentialData.requiresMasterKey = true;
          credentialData.username = 'Locked - Decryption Failed';
          credentialData.decrypted = false;
        }
      } else {
        console.log('No master key or user data available for decryption');
        credentialData.requiresMasterKey = true;
        credentialData.username = 'Locked - Master Key Required';
        credentialData.decrypted = false;
      }
      
      return credentialData;
      
    } catch (error) {
      console.error('Error processing vault item', vaultItem.id, error);
      return {
        id: vaultItem.id,
        username: 'Error Processing',
        password: '',
        url: 'Error',
        category: vaultItem.category || 'error',
        requiresMasterKey: false,
        error: error.message
      };
    }
  }

  // Extract encrypted data from vault item using different possible structures
  extractEncryptedData(vault) {
    console.log('Extracting encrypted data from vault:', vault.id);
    
    // Check each field combination with proper validation
    const combinations = [
      { 
        condition: () => vault.encrypted_data && vault.encryption_salt && 
                      typeof vault.encrypted_data === 'string' && vault.encrypted_data.length > 0 &&
                      typeof vault.encryption_salt === 'string' && vault.encryption_salt.length > 0,
        data: () => ({
          encrypted_data: vault.encrypted_data,
          encryption_salt: vault.encryption_salt,
          version: vault.version || '1.0'
        }),
        name: 'encrypted_data + encryption_salt'
      },
      { 
        condition: () => vault.data && vault.salt && 
                      typeof vault.data === 'string' && vault.data.length > 0 &&
                      typeof vault.salt === 'string' && vault.salt.length > 0,
        data: () => ({
          data: vault.data,
          salt: vault.salt,
          version: vault.version || '1.0'
        }),
        name: 'data + salt'
      },
      { 
        condition: () => vault.encrypted_data && vault.salt && 
                      typeof vault.encrypted_data === 'string' && vault.encrypted_data.length > 0 &&
                      typeof vault.salt === 'string' && vault.salt.length > 0,
        data: () => ({
          encrypted_data: vault.encrypted_data,
          salt: vault.salt,
          version: vault.version || '1.0'
        }),
        name: 'encrypted_data + salt'
      },
      { 
        condition: () => vault.data && vault.encryption_salt && 
                      typeof vault.data === 'string' && vault.data.length > 0 &&
                      typeof vault.encryption_salt === 'string' && vault.encryption_salt.length > 0,
        data: () => ({
          data: vault.data,
          encryption_salt: vault.encryption_salt,
          version: vault.version || '1.0'
        }),
        name: 'data + encryption_salt'
      }
    ];

    for (const combo of combinations) {
      if (combo.condition()) {
        console.log(`Found valid encrypted data structure: ${combo.name}`);
        const result = combo.data();
        console.log('Encrypted data result:', result);
        return result;
      }
    }

    console.log('No valid encrypted data combination found');
    console.log('Available fields:', {
      encrypted_data: vault.encrypted_data,
      encryption_salt: vault.encryption_salt,
      data: vault.data,
      salt: vault.salt
    });
    return null;
  }

  async decryptVaultItem(vault, masterKey, userEmail) {
    try {
      console.log('decryptVaultItem called with vault:', vault.id);
      
      const encryptedData = this.extractEncryptedData(vault);
      
      if (!encryptedData) {
        throw new Error('No valid encrypted data found in vault item');
      }

      console.log('Encrypted data structure for decryption:', encryptedData);

      const decryptedData = await CryptoService.decryptData(encryptedData, masterKey, userEmail);
      
      if (!decryptedData || decryptedData.length === 0) {
        throw new Error('Decryption returned empty data');
      }
      
      return decryptedData;
      
    } catch (error) {
      console.error('Vault decryption failed:', error);
      throw error;
    }
  }

  async decryptSingleCredential(credentialId, masterKey = null, userData = null) {
    const storage = await safeGet(['vaultData']);
    
    if (!storage.vaultData) {
      throw new Error('No vault data available');
    }
    
    const vaultItem = storage.vaultData.find(item => item.id === credentialId);
    if (!vaultItem) {
      throw new Error('Credential not found');
    }
    
    // FIX: Always use the provided masterKey first, never fall back to stored keys
    // This ensures we use the newly entered master key for decryption
    const decryptionKey = masterKey; // Use ONLY the provided master key
    
    if (!decryptionKey) {
      throw new Error('Master key required for decryption');
    }

    if (!userData || !userData.email) {
      throw new Error('User data required for decryption');
    }
    
    try {
      const decrypted = await this.decryptVaultItem(vaultItem, decryptionKey, userData.email);
      
      const firstCredential = Array.isArray(decrypted) && decrypted.length > 0 ? decrypted[0] : decrypted;
      
      return {
        success: true,
        credential: {
          ...vaultItem,
          username: firstCredential.username || firstCredential.email,
          password: firstCredential.password,
          url: firstCredential.url || vaultItem.url,
          title: firstCredential.title,
          notes: firstCredential.notes,
          decrypted: true,
          requiresMasterKey: false
        }
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async detectLoginForms(tabId, url) {
    try {
      const credentials = await this.getCredentialsForDomain(url);
      if (credentials.length > 0) {
        chrome.tabs.sendMessage(tabId, {
          type: 'CREDENTIALS_AVAILABLE',
          credentials: credentials
        }).catch(err => {
          // Content script not ready - this is normal
        });
      }
    } catch (error) {
      console.error('Login form detection error:', error);
    }
  }

  async getCredentialsForDomain(url) {
    const storage = await safeGet(['vaultData']);
    return storage.vaultData || [];
  }

  async secureLogout() {
    SecureMemory.clearAll();
    await chrome.storage.local.remove([
      'authToken', 'userData', 'userApiKey', 'vaultData', 'lastSync'
    ]);
  }
}

// Initialize when background script loads
const backgroundManager = new BackgroundManager();