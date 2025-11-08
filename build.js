/*
 * Vibe coded Node.js script that turns a Pouët list
 * into a nice html page with YouTube videos.
 *
 * @author mrdoob
 * @license MIT
 * @version 1.0.2
 */

const https = require('https');
const fs = require('fs').promises;

// Configuration
const CONFIG = {
  POUET_API_BASE: 'https://api.pouet.net/v1',
  POUET_LIST_ID: '321', // mrdoob's faves
  DATA_FILE: 'youtube.json',
  IMAGE_DIR: 'img',
  DELAYS: {
    API_FETCH: 200, // Delay between API calls
    THUMBNAIL_DOWNLOAD: 100
  },
  POUET_BASE_URL: 'https://www.pouet.net'
};

const IMAGE_EXTENSIONS = ['.jpg', '.gif', '.png'];

// Utility functions
function createPouetProdUrl(prodId) {
  return `${CONFIG.POUET_BASE_URL}/prod.php?which=${prodId}`;
}

function formatDateForDisplay(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const options = { year: 'numeric', month: 'short' };
  return date.toLocaleDateString('en-US', options);
}


async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function generateCSS() {
  return `
    body {
        margin: 0;
        padding: 20px;
        background: #1a1a1a;
        color: #fff;
        font-family: Arial, sans-serif;
    }
    a {
        color: #fff;
        text-decoration: underline;
        transition: color 0.3s ease;
    }
    a:hover {
        color: #4da6ff;
    }
    h1 {
        font-size: 16px;
        text-align: center;
        font-weight: normal;
        margin-bottom: 30px;
    }
    h2 {
        font-weight: normal;
    }
    .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
        gap: 20px;
    }
    .demo {
        position: relative;
        background: #000000;
        border-radius: 8px;
        overflow: hidden;
        transition: transform 0.2s;
        cursor: pointer;
    }
    .demo:hover {
        transform: scale(1.05);
    }
    .demo-image {
        width: 100%;
        aspect-ratio: 16 / 9;
        background-size: 100% auto;
        background-position: center center;
        background-repeat: no-repeat;
        background-color: #000;
    }
    .footer {
        margin-top: 30px;
        text-align: center;
        color: #666;
        font-size: 14px;
    }
    .footer a {
        color: #4da6ff;
        text-decoration: underline;
        transition: color 0.3s ease;
    }
    .footer a:hover {
        color: #fff;
    }
    .modal-wrapper {
        position: relative;
        width: 90vw;
        max-width: 1200px;
        max-height: calc(100vh - 100px);
    }
    .modal-header {
        position: absolute;
        top: -35px;
        left: 0;
        right: 0;
        font-size: 18px;
        color: #fff;
        text-align: center;
    }
    .modal-header a {
        color: #fff;
    }
    .modal-header .group {
        color: #888;
    }
    .modal-footer {
        position: absolute;
        bottom: -35px;
        left: 0;
        right: 0;
        font-size: 16px;
        color: #666;
        text-align: center;
    }
    .modal-no-youtube {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 100%;
        color: #666;
        font-size: 20px;
        text-align: center;
    }
    
    .modal-overlay {
        display: flex;
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        backdrop-filter: blur(0px);
        background: rgba(0, 0, 0, 0);
        z-index: 1000;
        justify-content: center;
        align-items: center;
        pointer-events: none;
        transition: backdrop-filter 0.3s ease, background-color 0.3s ease;
    }
    .modal-overlay.active {
        backdrop-filter: blur(10px);
        background: rgba(0, 0, 0, 0.7);
        pointer-events: auto;
    }
    .modal-content {
        width: 100%;
        aspect-ratio: 16 / 9;
        padding: 20px;
        background: black;
        box-sizing: border-box;
        border-radius: 8px;
    }
    .modal-wrapper {
        opacity: 0;
        transform: scale(0.95);
        transition: opacity 0.3s ease, transform 0.3s ease;
    }
    .modal-overlay.active .modal-wrapper {
        opacity: 1;
        transform: scale(1);
    }
    .modal-content iframe {
        width: 100%;
        height: 100%;
        border: none;
        display: block;
    }
    .modal-close {
        position: absolute;
        top: -45px;
        right: 0;
        background: none;
        border: none;
        color: #fff;
        font-size: 36px;
        cursor: pointer;
        padding: 0;
        width: 40px;
        height: 40px;
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10;
        transition: all 0.3s ease;
    }
    .modal-close:hover {
        color: #fff;
    }
  `;
}

function fetchJSON(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function fetchPouetList(listId) {
  const url = `${CONFIG.POUET_API_BASE}/lists/?id=${listId}`;
  const response = await fetchJSON(url);
  
  if (!response.success || !response.list || !response.list.prods) {
    throw new Error('Failed to fetch list from Pouet API');
  }
  
  return response.list.prods.map(item => item.prod);
}

async function fetchProductionDetails(prodId) {
  const url = `${CONFIG.POUET_API_BASE}/prod/?id=${prodId}`;
  const response = await fetchJSON(url);
  
  if (!response.success || !response.prod) {
    throw new Error(`Failed to fetch production ${prodId} from Pouet API`);
  }
  
  return response.prod;
}

function extractYouTubeId(downloadLinks) {
  if (!downloadLinks) return null;
  
  const youtubeLink = downloadLinks.find(link => 
    link.type && link.type.toLowerCase() === 'youtube' && link.link
  );
  
  if (!youtubeLink) return null;
  
  // Extract YouTube ID from various YouTube URL formats
  const match = youtubeLink.link.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

async function downloadImage(url, filepath) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`Failed to download: ${res.statusCode}`));
        return;
      }
      
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', async () => {
        try {
          await fs.writeFile(filepath, Buffer.concat(chunks));
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    }).on('error', reject);
  });
}

async function fileExists(path) {
  try {
    await fs.access(path);
    return true;
  } catch {
    return false;
  }
}

async function fetchThumbnails(demos) {
  console.log(`Processing thumbnails for ${demos.length} demos...`);
  
  // Create img directory if it doesn't exist
  try {
    await fs.mkdir('img');
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  
  for (const demo of demos) {
    try {
      const paddedId = demo.prodId.padStart(8, '0');
      
      // Check if we already have an image file for this demo (any extension)
      let existingFile = null;
      for (const ext of IMAGE_EXTENSIONS) {
        const possiblePath = `img/${paddedId}${ext}`;
        if (await fileExists(possiblePath)) {
          existingFile = possiblePath;
          break;
        }
      }
      
      if (existingFile) {
        demo.thumbnailUrl = existingFile;
        continue;
      }
      
      // Now we need to get the screenshot URL
      let screenshotUrl = demo.screenshot;
      
      // If no screenshot URL from list API, fetch from individual prod API
      if (!screenshotUrl) {
        // Fetch individual production details to get screenshot URL
        console.log(`Fetching screenshot URL for: ${demo.title} (ID: ${demo.prodId})`);
        try {
          const prodDetails = await fetchProductionDetails(demo.prodId);
          screenshotUrl = prodDetails.screenshot;
          await delay(CONFIG.DELAYS.API_FETCH);
        } catch (error) {
          console.error(`  Error fetching prod details: ${error.message}`);
        }
      }
      
      // Download the screenshot if we have a URL
      if (screenshotUrl) {
        // Extract extension from the screenshot URL
        const urlParts = screenshotUrl.split('.');
        const extension = '.' + urlParts[urlParts.length - 1];
        const localPath = `img/${paddedId}${extension}`;
        
        console.log(`Downloading screenshot: ${demo.title}`);
        try {
          await downloadImage(screenshotUrl, localPath);
          demo.thumbnailUrl = localPath;
        } catch (err) {
          console.log(`  Failed to download: ${err.message}`);
          demo.thumbnailUrl = null;
        }
      } else {
        console.log(`  No screenshot URL found for ${demo.title}`);
        demo.thumbnailUrl = null;
      }
      
      // Small delay to be polite to the server
      await delay(CONFIG.DELAYS.THUMBNAIL_DOWNLOAD);
    } catch (error) {
      console.error(`Error processing ${demo.title}:`, error.message);
      demo.thumbnailUrl = null;
    }
  }
}

function sortByReleaseDate(demos) {
  return demos.sort((a, b) => {
    if (!a.releaseDate && !b.releaseDate) return 0;
    if (!a.releaseDate) return 1;
    if (!b.releaseDate) return -1;
    
    const dateA = new Date(a.releaseDate);
    const dateB = new Date(b.releaseDate);
    
    return dateB - dateA; // Most recent first
  });
}

function generateHTML(demos) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>mrdoob's demoscene collection</title>
    <style>${generateCSS()}</style>
</head>
<body>
    <h1><a href="https://www.pouet.net/">favorite</a> demoscene collection</h1> 
    <p style="text-align: center; color: #666; font-size: 14px; margin-top: -20px; margin-bottom: 30px;" data-build-time="${new Date().toISOString()}">${demos.length} prods · last updated <span id="last-updated">just now</span></p>
    <div class="grid">
${demos.map(demo => {
    return `
        <div class="demo" 
            data-prodid="${demo.prodId}"
            data-title="${demo.title.replace(/"/g, '&quot;')}"
            data-group="${demo.groupName || ''}"
            data-youtube="${demo.youtubeId || ''}"
            data-url="${demo.prodUrl}"
            data-date="${formatDateForDisplay(demo.releaseDate)}"
            onclick="openModalFromElement(this)">
            <div class="demo-image" style="background-image: url('${demo.thumbnailUrl}');"></div>
        </div>`;
}).join('')}
    </div>

    <!-- Footer -->
    <div class="footer">
        Made with <a href="build.js">this</a></a>.
    </div>
    
    <!-- Modal -->
    <div id="modal" class="modal-overlay" onclick="closeModal(event)">
        <div class="modal-wrapper">
            <button class="modal-close" onclick="closeModal()">&times;</button>
            <div class="modal-header" id="modal-header">
            </div>
            <div class="modal-content">
                <div id="modal-body" style="height: 100%;">
                    <iframe id="youtube-iframe" src="" allowfullscreen style="width: 100%; height: 100%; border: none; display: block;"></iframe>
                    <div id="no-youtube-message" class="modal-no-youtube" style="display: none;">
                        <div>
                            <p>YouTube video not available</p>
                            <p style="margin-top: 10px; font-size: 16px;">View on Pouët instead</p>
                        </div>
                    </div>
                </div>
            </div>
            <div class="modal-footer" id="modal-footer">
            </div>
        </div>
    </div>
    
    <script>
        
        function openModalFromElement(element) {
            const prodId = element.dataset.prodid;
            const title = element.dataset.title;
            const groupName = element.dataset.group;
            const youtubeId = element.dataset.youtube;
            const prodUrl = element.dataset.url;
            const releaseDate = element.dataset.date;
            
            openModal(prodId, title, groupName, youtubeId, prodUrl, releaseDate);
        }
        
        function openModal(prodId, title, groupName, youtubeId, prodUrl, releaseDate) {
            const modal = document.getElementById('modal');
            const headerElement = document.getElementById('modal-header');
            const iframe = document.getElementById('youtube-iframe');
            const noYouTubeMessage = document.getElementById('no-youtube-message');
            
            // Build header HTML
            let headerHTML = '<a href="' + prodUrl + '" target="_blank">' + title + '</a>';
            
            if (groupName && groupName !== 'null') {
                headerHTML += ' <span class="group">by ' + groupName + '</span>';
            }
            
            headerElement.innerHTML = headerHTML;
            
            // Set footer with release date
            const footerElement = document.getElementById('modal-footer');
            footerElement.textContent = releaseDate;
            
            // Show YouTube or message
            if (youtubeId && youtubeId !== 'undefined') {
                iframe.src = 'https://www.youtube.com/embed/' + youtubeId + '?autoplay=1&rel=0&modestbranding=1';
                iframe.style.display = 'block';
                noYouTubeMessage.style.display = 'none';
            } else {
                iframe.style.display = 'none';
                noYouTubeMessage.style.display = 'flex';
            }
            
            modal.classList.add('active');
            document.body.style.overflow = 'hidden';
        }
        
        function closeModal(event) {
            if (event && event.target !== event.currentTarget && !event.target.classList.contains('modal-close') && !event.target.classList.contains('modal-wrapper')) {
                return;
            }
            
            const modal = document.getElementById('modal');
            const iframe = document.getElementById('youtube-iframe');
            iframe.src = '';
            modal.classList.remove('active');
            document.body.style.overflow = 'auto';
        }
        
        // Close modal with Escape key
        document.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                closeModal();
            }
        });
        
        // Update relative time
        function updateRelativeTime() {
            const buildTimeElement = document.querySelector('[data-build-time]');
            const lastUpdatedElement = document.getElementById('last-updated');
            
            if (buildTimeElement && lastUpdatedElement) {
                const buildTime = new Date(buildTimeElement.getAttribute('data-build-time'));
                const now = new Date();
                const diff = now - buildTime;
                
                const seconds = Math.floor(diff / 1000);
                const minutes = Math.floor(seconds / 60);
                const hours = Math.floor(minutes / 60);
                const days = Math.floor(hours / 24);
                const months = Math.floor(days / 30);
                const years = Math.floor(days / 365);
                
                let timeString;
                if (years > 0) timeString = years === 1 ? '1 year ago' : years + ' years ago';
                else if (months > 0) timeString = months === 1 ? '1 month ago' : months + ' months ago';
                else if (days > 0) timeString = days === 1 ? '1 day ago' : days + ' days ago';
                else if (hours > 0) timeString = hours === 1 ? '1 hour ago' : hours + ' hours ago';
                else if (minutes > 0) timeString = minutes === 1 ? '1 minute ago' : minutes + ' minutes ago';
                else timeString = seconds === 1 ? '1 second ago' : seconds + ' seconds ago';
                
                lastUpdatedElement.textContent = timeString;
            }
        }
        
        // Update on page load
        updateRelativeTime();
    </script>
</body>
</html>`;
  
  return html;
}

async function loadCachedData() {
  try {
    const data = await fs.readFile(CONFIG.DATA_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return {};
  }
}

async function saveCachedData(data) {
  await fs.writeFile(CONFIG.DATA_FILE, JSON.stringify(data, null, 2));
}

async function fetchYouTubeIds(demos) {
  console.log('Loading cached YouTube data...');
  const cachedData = await loadCachedData();
  let updated = false;
  
  console.log(`Checking YouTube IDs for ${demos.length} demos...`);
  let fetchCount = 0;
  
  for (const demo of demos) {
    // Check if we already have YouTube ID in cache
    if (cachedData[demo.prodId] && cachedData[demo.prodId].youtube) {
      demo.youtubeId = cachedData[demo.prodId].youtube;
      continue;
    }
    
    // Skip if downloadLinks already exists (from list API) and has YouTube
    if (demo.downloadLinks) {
      const youtubeId = extractYouTubeId(demo.downloadLinks);
      if (youtubeId) {
        demo.youtubeId = youtubeId;
        continue;
      }
    }
    
    // Fetch individual production details
    console.log(`Fetching details for: ${demo.title} (ID: ${demo.prodId})`);
    try {
      const prodDetails = await fetchProductionDetails(demo.prodId);
      demo.youtubeId = extractYouTubeId(prodDetails.downloadLinks);
      
      // Cache the YouTube ID
      if (!cachedData[demo.prodId]) {
        cachedData[demo.prodId] = {};
      }
      
      if (demo.youtubeId) {
        console.log(`  Found YouTube ID: ${demo.youtubeId}`);
        cachedData[demo.prodId].youtube = demo.youtubeId;
        updated = true;
      } else {
        console.log(`  No YouTube ID found`);
      }
      
      fetchCount++;
      
      // Save cache periodically
      if (updated && fetchCount % 10 === 0) {
        await saveCachedData(cachedData);
        updated = false;
      }
      
      // Be polite to the API
      await delay(CONFIG.DELAYS.API_FETCH);
    } catch (error) {
      console.error(`  Error fetching prod details: ${error.message}`);
    }
  }
  
  // Final save
  if (updated) {
    await saveCachedData(cachedData);
  }
  
  console.log(`Fetched ${fetchCount} new production details`);
}


async function main() {
  try {
    console.log('Fetching Pouet list...');
    const prods = await fetchPouetList(CONFIG.POUET_LIST_ID);
    console.log(`Found ${prods.length} productions in the list`);
    
    // Transform API data to our format
    const demos = prods.map(prod => ({
      prodId: prod.id,
      title: prod.name,
      groupName: prod.groups && prod.groups.length > 0 ? prod.groups[0].name : null,
      releaseDate: prod.releaseDate,
      prodUrl: createPouetProdUrl(prod.id),
      screenshot: prod.screenshot,
      downloadLinks: prod.downloadLinks || null,
      youtubeId: null
    }));
    
    console.log('Fetching YouTube IDs...');
    await fetchYouTubeIds(demos);
    
    console.log('Fetching thumbnails...');
    await fetchThumbnails(demos);
    
    console.log('Sorting by release date...');
    const sortedDemos = sortByReleaseDate(demos);
    
    console.log('Generating HTML...');
    const html = generateHTML(sortedDemos);
    
    await fs.writeFile('index.html', html);
    console.log('Successfully created index.html');
    
  } catch (error) {
    console.error('Error:', error);
  }
}

main();
