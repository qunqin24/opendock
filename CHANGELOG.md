# Changelog

## [0.2.0](https://github.com/qunqin24/opendock/compare/v0.1.0...v0.2.0) (2026-11-30)


### Features

* **api:** review API with admin-managed keys ([391c1c9](https://github.com/qunqin24/opendock/commit/391c1c906ab89084823cd0a14f2a2824077104f2))
* **api:** review API with admin-managed keys for scripts and agents ([1bc324f](https://github.com/qunqin24/opendock/commit/1bc324f5154a12a6955ddf36e4a7142c5b40df39))
* **seo:** structured data, share cards, category landing pages ([8908fab](https://github.com/qunqin24/opendock/commit/8908fab38331aed1b3c9821fe66b1ab2b07d37c9))
* **seo:** structured data, share cards, category landing pages ([ca23790](https://github.com/qunqin24/opendock/commit/ca237909fc26888c05b4f8b9b1202275a4c6b7bd))
* **web:** Umami analytics for the public pages ([deaf225](https://github.com/qunqin24/opendock/commit/deaf2255bedf574f14f92cf9bf89bec56d9e7162))
* **web:** Umami analytics for the public pages, set in the admin ([13d5981](https://github.com/qunqin24/opendock/commit/13d598117ae18e683dcdf1c45a6fbad1a7ad5c66))


### Bug Fixes

* **admin:** say a GitHub token is needed before a refresh can run ([f20c662](https://github.com/qunqin24/opendock/commit/f20c662630e57972e41ad4d35a70e5dca06d419a))
* **admin:** say a GitHub token is needed before a refresh can run ([6254913](https://github.com/qunqin24/opendock/commit/625491309bc2257a5790eb03dc22e675b833762c))


### Build and Deployment

* **deps:** bump TypeScript to 7, @hookform/resolvers to 7 and minor updates ([720c91f](https://github.com/qunqin24/opendock/commit/720c91fa0d51f3e88730442dcf4db32ec16b64d6))
* **deps:** TypeScript 7, @hookform/resolvers 7 and minor updates ([699f0f7](https://github.com/qunqin24/opendock/commit/699f0f77c4e676cae43a96829aad67e57d142798))

## 0.1.0 (2026-11-30)

First release of the Next.js site.


### Features

* **admin:** show the running version and check GitHub for new releases ([b346f2e](https://github.com/qunqin24/opendock/commit/b346f2eeab602636e9b5e15df7a77d3c33c11e88))
* **deploy:** Docker image, compose setup and CI/CD workflows ([4a19876](https://github.com/qunqin24/opendock/commit/4a1987608f58268cc7fb12bb2d88854db86dee6f))
* **i18n:** add 8 interface languages and a language menu that keeps your place ([e6f0faa](https://github.com/qunqin24/opendock/commit/e6f0faa3d14023e82b1941685b0abfa2aa3b5a38))
* **i18n:** category names and plugin descriptions in every site language ([c598df8](https://github.com/qunqin24/opendock/commit/c598df8cdbbc49c041327934eecb7c28704e687c))
* **web,admin:** redesigned home and plugin cards, admin audit log and sessions ([243334e](https://github.com/qunqin24/opendock/commit/243334e5953922659b0f3ab0f59770e348b7c68b))
* **web:** one submit page for listing a plugin and changing its category ([4972891](https://github.com/qunqin24/opendock/commit/49728915bcf69aabf611e17d1f26dc9033769fa9))
* **web:** owner avatars on every plugin list; paginate author pages ([60f139d](https://github.com/qunqin24/opendock/commit/60f139d20efe66a96c15dae0615db0835c8c38a6))


### Bug Fixes

* **admin:** keep filters and the review tab when searching or paging ([6bf658d](https://github.com/qunqin24/opendock/commit/6bf658db6184feb23999691fecbc2c27cb8709b2))
* **build:** pnpm start loads apps/web/.env.local ([e2cc868](https://github.com/qunqin24/opendock/commit/e2cc868e7bc7b4af28dfc4cf5acb57c625468c08))
* **build:** pnpm start reads data, crawler and migrations from the checkout ([ee60a0e](https://github.com/qunqin24/opendock/commit/ee60a0e5a2ace22e51d4ed5536bdb57e00096136))
* **data:** credit republished forks to their publisher, not the original ([c2bd092](https://github.com/qunqin24/opendock/commit/c2bd0928c6b7d315e29af6dd232f516c90a383e0))
* **data:** flag npm download counts that could not be fetched ([#12](https://github.com/qunqin24/opendock/issues/12)) ([d3efad6](https://github.com/qunqin24/opendock/commit/d3efad6c174d1e9c7d87c222a19176a8ebf8cbc3))
* **web:** link republished forks to their npm publisher, not a GitHub account ([8344e1e](https://github.com/qunqin24/opendock/commit/8344e1e4bf6689c78f1a4937c9e14290a248c205))
* **web:** resolve translated README images from the file's own folder ([b0edc5e](https://github.com/qunqin24/opendock/commit/b0edc5e033b15327911e71cf5edfddd47a054151))
* **web:** serve dotted slugs, 404 unknown locale paths, redirect old sitemaps ([0bc1608](https://github.com/qunqin24/opendock/commit/0bc1608262e46ff1af7deda8b4bf3a980f7e3cbe))


### Build and Deployment

* self-contained standalone build; start runs it with HOSTNAME=0.0.0.0 ([b1475bc](https://github.com/qunqin24/opendock/commit/b1475bc72bd7c36a32b2c916029f207255634010))
