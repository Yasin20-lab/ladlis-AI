# Chrome timing samples

Milliseconds shown as median / nearest-rank p95 (number of observations). A dash means there was no usable observation. Each run starts one server, one browser and one conversation. The first request is cold and all later requests are warm. Individual language columns combine typed and recorded turns. For voice, the time origin is the end of the injected question, for text it is submission. Activation measures synthetic input startup only. First token is time from the successful SDK request to the first non-empty model chunk, measured at the server. Recognition is time to a transcript in the combined stream. Full reply is the end of the chat stream. First audio measures the first non-silent Web Audio sample or native speech start event. Data excludes unavailable measurements and failed replies. Consult latency.json for every trial including errors.

| Version | Stage | Bengali | Hindi | English | Typed | Mic | Cold | Warm |
|---|---|---|---|---|---|---|---|---|
| before | activation | 6/10 (2) | 2/3 (2) | 2/2 (2) | — | 2/10 (6) | — | 2/10 (6) |
| before | vad | 763/770 (2) | 767/767 (2) | 770/771 (2) | — | 768/771 (6) | — | 768/771 (6) |
| before | recognition | 2704/2704 (1) | 2730/2730 (1) | 3802/3802 (1) | — | 2730/3802 (3) | — | 2730/3802 (3) |
| before | firstToken | 1282/5013 (9) | 1453/2050 (6) | 1409/2854 (7) | 1282/5013 (19) | 1825/2854 (3) | 1308/1308 (1) | 1328/3445 (21) |
| before | firstText | 1373/5311 (9) | 1710/2131 (5) | 1399/2917 (6) | 1373/5311 (19) | 2704/2704 (1) | 1862/1862 (1) | 1373/5311 (19) |
| before | firstSentence | 1373/5311 (9) | 1824/2730 (6) | 1484/3802 (7) | 1373/5311 (19) | 2730/3802 (3) | 1862/1862 (1) | 1484/3802 (21) |
| before | memory | 2/4 (9) | 1/2 (5) | 2/3 (6) | 2/4 (19) | 2/2 (1) | 2/2 (1) | 2/4 (19) |
| before | fullReply | 1487/5494 (9) | 1998/2342 (5) | 1475/3088 (6) | 1487/5494 (19) | 2872/2872 (1) | 1982/1982 (1) | 1487/5494 (19) |
| before | speechStart | 1490/5501 (9) | 2029/2345 (5) | 1484/3098 (6) | 1490/5501 (19) | 2877/2877 (1) | 1994/1994 (1) | 1490/5501 (19) |
| before | audioData | 3266/6220 (9) | 3041/4278 (5) | 2680/3871 (6) | 3041/6220 (19) | 3902/3902 (1) | 3402/3402 (1) | 3041/6220 (19) |
| before | firstAudio | 3458/6379 (9) | 3135/4650 (5) | 2800/3936 (6) | 3135/6379 (19) | 4243/4243 (1) | 3458/3458 (1) | 3135/6379 (19) |
| before | textToAudio | 1539/2657 (9) | 1425/2518 (5) | 1419/1723 (6) | 1425/2657 (19) | 1539/1539 (1) | 1596/1596 (1) | 1425/2657 (19) |
| after | activation | 4/6 (2) | 2/2 (2) | 3/4 (2) | — | 3/6 (6) | — | 3/6 (6) |
| after | vad | 560/572 (2) | 553/558 (2) | 525/543 (2) | — | 548/572 (6) | — | 548/572 (6) |
| after | recognition | 3395/3700 (2) | 5741/8868 (2) | 2310/2377 (2) | — | 2852/8868 (6) | — | 2852/8868 (6) |
| after | firstToken | 2741/6593 (10) | 1006/11176 (10) | 1328/1661 (10) | 1328/6593 (24) | 2169/8229 (6) | 3537/3537 (1) | 1445/8229 (29) |
| after | firstText | 3171/6804 (9) | 1698/11333 (10) | 1492/2467 (10) | 1524/6804 (23) | 2921/8868 (6) | 4078/4078 (1) | 1779/8868 (28) |
| after | firstSentence | 3171/6804 (9) | 1698/11333 (10) | 1492/2467 (10) | 1524/6804 (23) | 2921/8868 (6) | 4078/4078 (1) | 1839/8868 (28) |
| after | memory | 1/8 (9) | 1/3 (10) | 2/4 (10) | 1/3 (23) | 1/4 (6) | 1/1 (1) | 1/4 (28) |
| after | fullReply | 3298/6882 (9) | 1896/11603 (10) | 1588/2642 (10) | 1615/6882 (23) | 3104/9137 (6) | 4190/4190 (1) | 2014/9137 (28) |
| after | speechStart | 3166/6799 (9) | 1729/11330 (10) | 1490/2454 (10) | 1522/6799 (23) | 2911/8907 (6) | 4074/4074 (1) | 1876/8907 (28) |
| after | audioData | 5858/14462 (3) | 6653/7828 (2) | 3097/14438 (3) | 5478/14438 (7) | 14462/14462 (1) | 5088/5088 (1) | 5858/14462 (7) |
| after | firstAudio | 6190/14697 (3) | 6787/8005 (2) | 2771/14730 (9) | 4008/14730 (11) | 2932/14697 (3) | 5138/5138 (1) | 3468/14730 (13) |
| after | textToAudio | 1692/11526 (3) | 3847/6964 (2) | 635/13958 (9) | 1060/13958 (11) | 688/11526 (3) | 1060/1060 (1) | 731/13958 (13) |
