# Infinite Layers

A procedural incremental game built on the repository's plain HTML/CSS/JavaScript baseline. Start in Layer 1, grow Essence, and ascend to an endlessly generated sequence of layers.

## Play

Open `main.html` in a browser, or serve this directory with any static web server. Progress autosaves to browser local storage, with up to eight hours of offline production credited when you return. The gear menu supports save export/import and a full reset.

## Layer systems

Layer **n** generates exactly **n** slots each for upgrades, repeatable buyables, automatically earned milestones, and optional challenges. The content is procedural, so no layer data needs to be hand-authored. The interface paginates long lists (24 items per page) while the progression engine keeps item ownership sparse, allowing layer definitions to grow without allocating every slot in memory.

- **Upgrades:** one-time, layer-local production boosts.
- **Buyables:** repeatable layer-local generators with gradually rising costs.
- **Milestones:** n evenly spaced checkpoints on the road to ascension.
- **Challenges:** n optional, layer-specific production handicaps; each completion permanently improves production.
- **Ascension:** resets the current layer's local purchases and awards permanent Layer Shards. All layer goals and costs grow gradually; no paid content or cheats are needed.

Essence is tracked logarithmically so large numbers remain playable without an external big-number dependency. Production is soft-capped only to prevent numeric overflow; this does not create a progression wall.
