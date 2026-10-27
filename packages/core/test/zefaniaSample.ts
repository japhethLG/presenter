// A small Zefania XML Bible, for the unit tests and the browser tests
// (tools/e2e/web.mjs imports this file as it is).
// Zefania XML as the Cebuano Ang Biblia ships it: no book names, styled words, ¶ marks
export const ZEFANIA = `﻿<?xml version="1.0" encoding="utf-8"?>
<XMLBIBLE biblename="Cebuano Ang Biblia (Bugna Version)">
  <INFORMATION><title>Cebuano Ang Biblia (Bugna Version)</title><identifier>CEB-B</identifier><language>CEB</language><rights></rights></INFORMATION>
  <BIBLEBOOK bnumber="19"><CHAPTER cnumber="23">
    <VERS vnumber="1">Si Jehova mao ang akong magbalantay; <STYLE css="font-style:italic">dili</STYLE> ako magakulang.</VERS>
    <VERS vnumber="2">¶ Sa  mga lunhaw nga sibsibanan.</VERS>
  </CHAPTER></BIBLEBOOK>
  <BIBLEBOOK bnumber="43"><CHAPTER cnumber="1"><VERS vnumber="1">Sa sinugdan mao na ang Pulong.</VERS></CHAPTER>
    <CHAPTER cnumber="3"><VERS vnumber="16">Kay gihigugma pag-ayo sa Dios ang kalibutan.</VERS><VERS vnumber="17">Kay ang Dios wala magpadala.</VERS></CHAPTER></BIBLEBOOK>
  <BIBLEBOOK bnumber="66"><CHAPTER cnumber="1"><VERS vnumber="1">Ang Pinadayag ni Jesucristo.</VERS></CHAPTER></BIBLEBOOK>
</XMLBIBLE>`;
