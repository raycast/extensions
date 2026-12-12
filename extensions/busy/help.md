# Log in to Busy

1. Open [app.busy.no](https://app.busy.no) and sign in.
2. Open Developer Tools and go to the **Console**.
3. Paste this line and press Enter. (Chrome may ask you to type `allow pasting` first.)

   ```js
   (async()=>{const db=await new Promise((r,j)=>{const q=indexedDB.open("firebaseLocalStorageDb");q.onsuccess=()=>r(q.result);q.onerror=j});const all=await new Promise(r=>{const q=db.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll();q.onsuccess=()=>r(q.result)});const u=all.map(x=>x.value).find(v=>v&&v.stsTokenManager);if(!u){console.log("Not signed in to Busy in this tab");return}window.busyLogin=JSON.stringify({refreshToken:u.stsTokenManager.refreshToken,apiKey:u.apiKey});console.log("Ready. Now run the second line.")})()
   ```

   When it says "Ready", paste this second line and press Enter. It copies your login to the clipboard:

   ```js
   copy(busyLogin); delete window.busyLogin
   ```

4. Paste the clipboard text into **Busy Login** below.

If it stops working later, repeat the steps to get a fresh login.
