---
__filename: characterization-of-large-language-model-development-in-the-datacenter.md
__slug: characterization-of-large-language-model-development-in-the-datacenter
abstract: 这篇文章分析了在数据中心中开发大型语言模型（LLM）时遇到的资源利用不平衡、频繁硬件故障等挑战，并提出了优化解决方案。为了应对这些问题，文章首先介绍了一种增强容错的预训练系统，利用异步检查点保存、自动故障诊断和恢复，提升了训练稳定性；其次，通过解耦评估调度的方法，提高了评估反馈的及时性，从而优化了整体开发流程的效率。这些改进显著提升了资源利用率和开发效率。
author:
- 上海人工智能实验室
- 北大
- 上交
- 港中文
- 商汤
journal: NSDI
note: 1、可引用：故障、并行策略、队列时延、LLM特性、LLM流长度；！！！LLM部署工具链
status: 精读
tags:
- 集群
- LLM
- 部署
- 容错
- 调度
title: Characterization of Large Language Model Development in the Datacenter
year: 24
序号: '1'
挑读内容: null
概念: null
综述: null
---

# Characterization of Large Language Model Development in the Datacenter

## Abstract
这篇文章分析了在数据中心中开发大型语言模型（LLM）时遇到的资源利用不平衡、频繁硬件故障等挑战，并提出了优化解决方案。为了应对这些问题，文章首先介绍了一种增强容错的预训练系统，利用异步检查点保存、自动故障诊断和恢复，提升了训练稳定性；其次，通过解耦评估调度的方法，提高了评估反馈的及时性，从而优化了整体开发流程的效率。这些改进显著提升了资源利用率和开发效率。

## Notes
1、可引用：故障、并行策略、队列时延、LLM特性、LLM流长度；！！！LLM部署工具链

## Related Reading
- Add related work or datasets here.
