# Google Books Search for Raycast

Extension for Raycast to search [Google Books](https://books.google.com).

## Features

- **Search**: results update as you type and load more as you scroll
- **Detail Sidebar**: a panel in List view that you can show or hide, with type, author, publisher, published date, pages, rating, language, maturity, price, eBook status, ISBN, categories, and links
- **Multiple Views**: switch between List and Book Covers
- **Find More**: search for more books by the same author, publisher or category
- **Recent Searches**: pick up where you left off, remove one search or clear them all
- **Category Filter**: show only the books in one category
- **View Book Cover**: full-page cover image with actions to download, copy image, or copy URL

## Setup

You need a free Google Books API key: Google now rejects most searches made without one. Raycast asks for it the first time you open Search Books.

### Getting a Google Books API Key

1. [Enable the Books API](https://console.cloud.google.com/apis/library/books.googleapis.com) for a Google Cloud project (create a project if you don't have one)
2. Open [Credentials](https://console.cloud.google.com/apis/credentials) for the same project
3. Choose **Create credentials → API key**, and if asked to restrict the key, choose **Books API**
4. Copy the key into the **Google Books API Key** field in Raycast

To change the key later, open Search Books, press `⌘K` and choose **Configure Extension**.
