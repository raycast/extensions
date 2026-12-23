# Wiro AI Changelog

## [Prices That Match the Charge] - {PR_MERGE_DATE}

- On models where each input image adds to the price of every output file, the price line now counts the images you picked and says how much they add
- Models that make one file for each size, or for each file you pick, show the price of all of them: Smart Resize, Remove Background, the converters
- Search Models takes a model's discount off its price, your own discounts too
- The result of a model with a discount shows what you were charged, not the list price, or Free when it cost nothing
- The result of a workflow shows what you were charged a moment after it ends, or Free when it cost nothing. Until then, its cost is marked as the list price
- A price setting you empty, such as the number of images, is priced at the model's default, which the run uses
- After you change the API key, prices, tasks, workflows, agents and the balance of the old project no longer show while the new ones load
- Smart Resize has a field for its target sizes, so it runs from Run Any Model

## [Model ID Example] - 2026-12-13

- The model ID error now gives openai/gpt-image-2-6-sunburst as its example, since OpenAI ends GPT Image 2 on February 10, 2027

## [Initial Version] - 2026-11-30

- Generate Image: pick a text-to-image model from the Wiro AI catalog, write a prompt and see the price for your settings before you run it
- Edit Image: edit an image from Finder or the clipboard with a prompt, upscale it, remove its background or restore an old photo
- Generate Video: make a video from a prompt or from an image, follow the task and cancel it if you need to
- Generate Speech: read the selected text aloud with the model and voice you pick
- Generate Music: make music or a song from a prompt
- Transcribe Audio: turn an audio file into text
- Ask AI: chat with LLMs through the Wiro AI LLM gateway, with a model picker and follow-up questions
- Search Models: search the catalog by name or category, see details and prices, and open a model in the right form
- Run Any Model: run any model in the catalog with a form built from its inputs
- Run Workflow: run your workflows with their inputs and get every result
- Message Agent: message your deployed agents and read their replies
- Task History: browse your recent tasks with their results, cost and run time
- Wallet Balance: see your balance in the menu bar
- Results can be copied, saved to Downloads, shown in Finder or previewed with Quick Look
