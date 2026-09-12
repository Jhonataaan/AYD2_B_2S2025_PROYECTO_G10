const http = require('http');

async function testCatalog() {
  console.log('=== TEST 1: Categories ===');
  const catRes = await getJson('http://localhost:8080/api/products/categories');
  console.log('Categories Status:', catRes.status);
  console.log('Categories Count:', catRes.body.length);
  console.log('Categories:', catRes.body.map(c => `${c.name} (${c.slug})`).join(', '));

  console.log('\n=== TEST 2: Product List ===');
  const prodRes = await getJson('http://localhost:8080/api/products');
  console.log('Products Status:', prodRes.status);
  console.log('Total Products:', prodRes.body.meta.total);
  console.log('Page:', prodRes.body.meta.page, 'of', prodRes.body.meta.totalPages);
  console.log('First 3 Products:');
  prodRes.body.data.slice(0, 3).forEach(p => {
    console.log(` - [${p.primarySku?.code || 'SKU'}] ${p.name} -> ${p.price?.formatted} (${p.category?.name})`);
  });

  console.log('\n=== TEST 3: Filter by Category (audio) ===');
  const audioRes = await getJson('http://localhost:8080/api/products?category=audio');
  console.log('Audio Products Status:', audioRes.status);
  console.log('Audio Products Found:', audioRes.body.data.length);
  audioRes.body.data.forEach(p => console.log(` - ${p.name}: ${p.price?.formatted}`));

  console.log('\n=== TEST 4: Search by Keyword (Nova) ===');
  const searchRes = await getJson('http://localhost:8080/api/products?q=Nova');
  console.log('Search Status:', searchRes.status);
  console.log('Search Results:', searchRes.body.data.map(p => p.name));

  console.log('\n=== TEST 5: Product Detail by Slug (audifonos-nova-pro) ===');
  const detailRes = await getJson('http://localhost:8080/api/products/audifonos-nova-pro');
  console.log('Detail Status:', detailRes.status);
  console.log('Product Name:', detailRes.body.name);
  console.log('Brand:', detailRes.body.brand);
  console.log('SKUs count:', detailRes.body.skus.length);
  detailRes.body.skus.forEach(s => {
    console.log(`   * SKU: ${s.code} | ${s.name} | ${s.price?.formatted} | Attributes:`, JSON.stringify(s.attributes));
  });

  console.log('\n=== TEST 6: Non-existent product (404 Problem Details) ===');
  const notFoundRes = await getJson('http://localhost:8080/api/products/non-existent-product');
  console.log('Not Found Status:', notFoundRes.status);
  console.log('Problem Details:', notFoundRes.body);
}

function getJson(urlStr) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + (url.search || ''),
      method: 'GET',
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode, body: raw });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

testCatalog().catch(console.error);
