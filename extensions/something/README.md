# Something

Something is a fuzzy file finder extension, similar to [Everything](https://www.voidtools.com/support/everything/) for Windows. It achieves near typing speed performance (in most cases), while having a very low memory footprint. It searches for files based on their full path and sorts them according to how well they match the user query.**** 

<p align="center">
  <img src="media/correct-search.png" alt="Search with a correct query" width="49%">
  <img src="media/typo-search.png" alt="Search with a typo in the query" width="49%">
</p>

## Installing
Before installing the extension, you should install the `something-daemon`. You need [Homebrew](https://brew.sh) for that:
```bash
brew update
brew tap StoyanMalinin/tap
brew install something-daemon
```

```bash
brew services start something-daemon # recommended if you want it to start on startup
```

Once you start the daemon, allow access in all dialogs (if you want these folders indexed) and optionally navigate to **System settings > Privacy & Security > Full Disk Access > something-daemon**.

The daemon does not write to disk (except for initially creating the configuration file) and does not send any external internet traffic. More info on the security of the daemon [here](https://github.com/StoyanMalinin/something#security).

## Configuration
You can also configure which paths are *included* and which are *excluded* in the index with the configuration command. Just use the **Configure search** command! How many results a search returns is an extension preference (**Results per Search**), found in Raycast Settings > Extensions > Something.

<p align="center">
  <img src="media/configure-search.png" alt="Configure which files get indexed" width="49%">
</p>

**Note:** While the daemon is heavily optimized, it might still become too slow if you add too much stuff to index or you request too many search results.

## Updating the daemon
Over time new features could be added to the extension, so your daemon could become outdated. You should update and restart it like this:

```bash
brew update
brew upgrade StoyanMalinin/tap/something-daemon
```

Restarting it can either be using `brew services` or manual (just like installation).
```bash
brew services restart StoyanMalinin/tap/something-daemon # recommended
```

Note that you **must** re-add the disk permissions.

## Performance
The background daemon is designed to have minimal overhead. On my machine it consumes basically no CPU when idle and around **57MB** of memory for nearly **1.7 million** files indexed. The memory spikes around **3x** during indexing, which happens very rarely or when you force it (e.g. by changing the configuration).

<p align="center">
  <img src="media/fast-search.png" alt="Configure which files get indexed" width="49%">
</p>

## Uninstalling
Stop the daemon and remove it with Homebrew:
```bash
brew services stop something-daemon
brew uninstall something-daemon
```

Optionally remove the tap if you don't use anything else from it:
```bash
brew untap StoyanMalinin/tap
```

The daemon only leaves its configuration file and the socket directory behind. Delete them if you want a clean slate:
```bash
rm -rf ~/Library/Application\ Support/something ~/Library/Caches/something
```

Finally, remove **something-daemon** from **System settings > Privacy & Security > Full Disk Access** (select it and press the **−** button), and uninstall the extension from Raycast (open **Manage Extensions**, select Something and remove it).
