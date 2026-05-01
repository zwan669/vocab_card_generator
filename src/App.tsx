/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { Sparkles, Printer, FileText, FileDown, Plus, Trash2, Edit2, Check, AlertCircle, Type as TypeIcon } from 'lucide-react';
import Papa from 'papaparse';
import { GoogleGenAI, Type } from "@google/genai";
import './App.css';

interface Flashcard {
  id: string;
  word: string;
  pronunciation: string;
  pos: string;
  definition: string;
  example: string;
  exampleTranslation: string;
  pastTense?: string;
  pastParticiple?: string;
  cardType?: 'standard' | 'verb';
}

type AppMode = 'EDITOR' | 'PREVIEW';

export default function App() {
  const [mode, setMode] = useState<AppMode>('EDITOR');
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [manualImportType, setManualImportType] = useState<'standard' | 'verb'>('standard');

  const handleManualImport = () => {
    if (!inputText.trim()) {
      if (manualImportType === 'standard') {
        setErrorMsg('Please enter some text in the format: Word [[pronunciation]] | POS | Definition | Example | Example Translation');
      } else {
        setErrorMsg('Please enter some text in the format: Word | Definition | Past Tense | Past Participle');
      }
      return;
    }

    const lines = inputText.split('\n');
    const newCards: Flashcard[] = [];
    
    for (const line of lines) {
      if (!line.trim()) continue;
      // split by either full-width or half-width pipe
      const parts = line.split(/[|｜]/).map(s => s.trim());
      
      if (manualImportType === 'verb') {
        newCards.push({
          id: Math.random().toString(36).substring(2, 9),
          word: parts[0] || '',
          pronunciation: '',
          pos: 'v.',
          definition: parts[1] || '',
          example: '',
          exampleTranslation: '',
          pastTense: parts[2] || '',
          pastParticiple: parts[3] || '',
          cardType: 'verb'
        });
      } else if (parts.length >= 1) {
        let rawWord = parts[0] || '';
        let word = rawWord;
        let pronunciation = '';

        const match = rawWord.match(/^(.*?)\s*(\[\[.*?\]\]|\[.*?\]|\/.*?\/)\s*$/);
        if (match) {
          word = match[1].trim();
          let p = match[2].trim();
          if (p.startsWith('[[') && p.endsWith(']]')) {
             p = `[${p.substring(2, p.length - 2)}]`;
          }
          pronunciation = p;
        }

        newCards.push({
          id: Math.random().toString(36).substring(2, 9),
          word: word,
          pronunciation: pronunciation,
          pos: parts[1] || '',
          definition: parts[2] || '',
          example: parts[3] || '',
          exampleTranslation: parts[4] || '',
          cardType: 'standard'
        });
      }
    }
    
    if (newCards.length > 0) {
      setCards(prev => [...prev, ...newCards]);
      setInputText('');
      setErrorMsg('');
    } else {
      setErrorMsg('No valid lines found. Make sure you use pipes (|) to separate fields.');
    }
  };

  const generateDataWithAI = async () => {
    if (!inputText.trim()) {
      setErrorMsg('Please enter some text or words first.');
      return;
    }
    
    setIsLoading(true);
    setErrorMsg('');
    
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not set. Please configure it in your secrets.');
      }
      
      const ai = new GoogleGenAI({ apiKey });
      
       const prompt = `Given the following text or list of words, identify the core English vocabulary words the user wants to learn. For each word, provide:
1. "word": The word itself.
2. "pronunciation": Pronunciation in IPA (e.g. /əˈbændən/).
3. "pos": Part of speech abbreviation (e.g. n., v., adj.).
4. "definition": The concise Chinese definition.
5. "example": A short English example sentence. The target word MUST BE surrounded by <b> tags (e.g. I ate an <b>apple</b>.).
6. "exampleTranslation": The Chinese translation of the example sentence.

Return a JSON array of objects.

Input Text:
${inputText}`;

      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                 word: { type: Type.STRING },
                 pronunciation: { type: Type.STRING },
                 pos: { type: Type.STRING },
                 definition: { type: Type.STRING },
                 example: { type: Type.STRING },
                 exampleTranslation: { type: Type.STRING }
              },
              required: ["word", "pronunciation", "pos", "definition", "example", "exampleTranslation"]
            }
          }
        }
      });
      
      const textResponse = response.text;
      if (textResponse) {
        const parsed: Omit<Flashcard, 'id'>[] = JSON.parse(textResponse);
        const newCards: Flashcard[] = parsed.map(c => ({
          ...c,
          id: Math.random().toString(36).substring(2, 9),
          cardType: 'standard'
        }));
        setCards(prev => [...prev, ...newCards]);
        setInputText('');
      } else {
         setErrorMsg('Failed to generate response from AI.');
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'An error occurred while generating data via AI.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (file.name.endsWith('.csv')) {
        Papa.parse(text, {
          header: true,
          skipEmptyLines: true,
          complete: (results) => {
            const data = results.data as any[];
            const mapped = data.map(row => ({
              id: Math.random().toString(36).substring(2, 9),
              word: row.word || row.Word || '',
              pronunciation: row.pronunciation || row.Pronunciation || '',
              pos: row.pos || row.POS || row['Part of Speech'] || '',
              definition: row.definition || row.Definition || row.meaning || row.Meaning || '',
              example: row.example || row.Example || row['Example Sentence'] || '',
              exampleTranslation: row.exampleTranslation || row.translation || row.Translation || '',
              cardType: 'standard' as const
            }));
            setCards(prev => [...prev, ...mapped]);
          }
        });
      } else {
        // Just load as text into the textarea for AI or manual processing
        setInputText(text);
      }
    };
    reader.readAsText(file);
    // Reset file input
    e.target.value = '';
  };
  
  const updateCard = (id: string, field: keyof Flashcard, value: string) => {
    setCards(cards.map(c => c.id === id ? { ...c, [field]: value } : c));
  };
  
  const removeCard = (id: string) => {
    setCards(cards.filter(c => c.id !== id));
  };
  
  const addEmptyCard = () => {
    setCards([...cards, {
      id: Math.random().toString(36).substring(2, 9),
      word: 'New Word',
      pronunciation: '',
      pos: '',
      definition: '',
      example: '',
      exampleTranslation: '',
      cardType: 'standard'
    }]);
  };

  const renderEditor = () => {
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-8 animate-in fade-in duration-500">
        <div className="flex flex-col space-y-4 md:flex-row md:space-y-0 md:justify-between items-start md:items-center">
          <div>
            <h1 className="text-3xl font-serif text-gray-900 tracking-tight">Vocab Cards Generator</h1>
            <p className="text-gray-500 mt-1">Generate beautiful A4 printable flashcards from your vocabulary words.</p>
          </div>
          
          <div className="flex items-center space-x-3">
             <button 
                onClick={() => setMode('PREVIEW')} 
                disabled={cards.length === 0}
                className="bg-black text-white px-5 py-2.5 rounded-full font-medium tracking-wide text-sm hover:bg-gray-800 transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center shadow-lg hover:-translate-y-0.5 active:translate-y-0 duration-200"
              >
                <Printer className="w-4 h-4 mr-2" />
                Print Preview ({cards.length} cards)
             </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
              <h2 className="text-lg font-medium text-gray-900 mb-4 flex items-center">
                <FileText className="w-5 h-5 mr-2 text-indigo-500" />
                Add Words
              </h2>
              <textarea 
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Paste words for AI generation...&#10;OR paste manual format:&#10;Word [[pronunciation]] | POS | Definition | Example | Example Translation"
                className="w-full h-48 p-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-none font-sans text-sm text-gray-700"
              />
              
              <div className="mt-4 flex flex-col space-y-3">
                <button 
                  onClick={generateDataWithAI}
                  disabled={isLoading}
                  className="w-full relative bg-indigo-600 text-white p-3 rounded-xl font-medium hover:bg-indigo-700 transition disabled:opacity-70 disabled:cursor-wait flex items-center justify-center overflow-hidden group shadow-sm"
                >
                  <div className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]"></div>
                  {isLoading ? (
                    <span className="flex items-center">
                       <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                       </svg>
                       Generating AI Cards...
                    </span>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5 mr-2" />
                      Auto-Generate (AI)
                    </>
                  )}
                </button>
                
                <div className="flex flex-col space-y-2 pt-2">
                   <select 
                      value={manualImportType}
                      onChange={(e) => setManualImportType(e.target.value as 'standard' | 'verb')}
                      className="text-sm bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-gray-700 outline-none focus:border-emerald-500 w-full"
                   >
                      <option value="standard">Standard: Word | POS | Def | Ex | Trans</option>
                      <option value="verb">Verb: Word | Def | Past Tense | Past Participle</option>
                   </select>
                   <button 
                     onClick={handleManualImport}
                     disabled={isLoading}
                     className="w-full relative bg-emerald-600 text-white p-3 rounded-xl font-medium hover:bg-emerald-700 transition disabled:opacity-70 flex items-center justify-center group shadow-sm"
                   >
                     <FileText className="w-5 h-5 mr-2" />
                     Manual Import
                   </button>
                </div>
                
                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-gray-200"></div>
                  <span className="flex-shrink-0 mx-4 text-gray-400 text-xs">OR</span>
                  <div className="flex-grow border-t border-gray-200"></div>
                </div>
                
                <label className="w-full border-2 border-dashed border-gray-300 rounded-xl p-3 flex items-center justify-center text-gray-600 hover:border-indigo-500 hover:text-indigo-600 hover:bg-indigo-50 transition cursor-pointer">
                  <FileDown className="w-5 h-5 mr-2" />
                  <span className="font-medium text-sm">Upload CSV or TXT</span>
                  <input type="file" accept=".csv,.txt" className="hidden" onChange={handleFileUpload} />
                </label>
              </div>

              {errorMsg && (
                <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm flex items-start">
                  <AlertCircle className="w-4 h-4 mr-2 mt-0.5 flex-shrink-0" />
                  <p>{errorMsg}</p>
                </div>
              )}
            </div>
            
            <div className="bg-indigo-50 p-6 rounded-2xl border border-indigo-100">
               <h3 className="font-semibold text-indigo-900 mb-2">Instructions</h3>
               <ul className="text-sm text-indigo-800 space-y-2 list-disc pl-4">
                  <li><strong>AI Generate:</strong> Paste English words into the box and click AI generate. Pronunciations, POS, Chinese definitions, and examples will be automatically fetched.</li>
                  <li><strong>Manual Import:</strong> Paste data separated by pipes (pronunciation is optional), e.g.<br/><code className="bg-indigo-100 px-1 py-0.5 rounded ml-1 font-mono text-xs select-all">Word [[pron]] | POS | Definition | Example | Example Trans</code></li>
                  <li>In the Print Preview, every page displays 20 cards (4x5 grid). Back definitions align perfectly when printed <strong>Double-Sided (flip on short edge)</strong> since the paper is Landscape.</li>
               </ul>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
             <div className="flex justify-between items-end pb-2 border-b border-gray-200">
                 <h2 className="text-xl font-medium text-gray-900 flex items-center">
                   <TypeIcon className="w-5 h-5 mr-2 text-gray-500" />
                   Card Collection
                 </h2>
                 <button onClick={addEmptyCard} className="text-sm font-medium text-indigo-600 hover:text-indigo-800 flex items-center bg-indigo-50 px-3 py-1.5 rounded-lg transition">
                    <Plus className="w-4 h-4 mr-1" /> Add Empty Card
                 </button>
             </div>
             
             {cards.length === 0 ? (
               <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50 text-gray-400">
                  <Sparkles className="w-8 h-8 mb-3 opacity-50" />
                  <p>Your library is empty.</p>
                  <p className="text-sm mt-1">Add some text on the left to generate cards.</p>
               </div>
             ) : (
                <div className="space-y-3 max-h-[800px] overflow-y-auto pr-2 custom-scrollbar">
                   {cards.map((card, index) => (
                      <div key={card.id} className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex flex-col space-y-3 relative group">
                         <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition">
                            <button onClick={() => removeCard(card.id)} className="p-1.5 text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-md transition">
                              <Trash2 className="w-4 h-4" />
                            </button>
                         </div>
                         <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="col-span-2 md:col-span-1">
                               <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Word</label>
                               <input value={card.word} onChange={e => updateCard(card.id, 'word', e.target.value)} className="w-full block font-medium text-gray-900 border-b border-transparent hover:border-gray-300 focus:border-indigo-500 focus:outline-none py-1 transition" />
                            </div>
                            <div className="col-span-1">
                               <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Pronunciation</label>
                               <input value={card.pronunciation} onChange={e => updateCard(card.id, 'pronunciation', e.target.value)} className="w-full block text-sm text-gray-600 border-b border-transparent hover:border-gray-300 focus:border-indigo-500 focus:outline-none py-1 transition" />
                            </div>
                            <div className="col-span-1">
                               <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">POS</label>
                               <input value={card.pos} onChange={e => updateCard(card.id, 'pos', e.target.value)} className="w-full block text-sm text-gray-600 border-b border-transparent hover:border-gray-300 focus:border-indigo-500 focus:outline-none py-1 transition" />
                            </div>
                         </div>
                         <div className="border-t border-gray-100 pt-3 flex justify-between items-center">
                            <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Definition (Back)</label>
                            <select 
                              value={card.cardType || 'standard'} 
                              onChange={e => updateCard(card.id, 'cardType', e.target.value)}
                              className="text-[10px] uppercase font-bold text-indigo-600 bg-indigo-50 border border-indigo-100 rounded px-2 py-0.5"
                            >
                               <option value="standard">Standard Card</option>
                               <option value="verb">Verb Forms Card</option>
                            </select>
                         </div>
                         <div>
                            <input value={card.definition} onChange={e => updateCard(card.id, 'definition', e.target.value)} className="w-full block text-sm text-gray-800 border-b border-transparent hover:border-gray-300 focus:border-indigo-500 focus:outline-none py-1 transition" />
                         </div>
                         
                         {card.cardType === 'verb' ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-gray-100 pt-3">
                               <div>
                                  <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Past Tense (Back)</label>
                                  <input value={card.pastTense || ''} onChange={e => updateCard(card.id, 'pastTense', e.target.value)} className="w-full block text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded p-2 focus:border-indigo-500 focus:bg-white focus:outline-none transition" />
                               </div>
                               <div>
                                  <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Past Participle (Back)</label>
                                  <input value={card.pastParticiple || ''} onChange={e => updateCard(card.id, 'pastParticiple', e.target.value)} className="w-full block text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded p-2 focus:border-indigo-500 focus:bg-white focus:outline-none transition" />
                               </div>
                            </div>
                         ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-gray-100 pt-3">
                               <div>
                                  <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Example sentence (Front)</label>
                                  <textarea value={card.example} onChange={e => updateCard(card.id, 'example', e.target.value)} rows={2} className="w-full block text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded p-2 focus:border-indigo-500 focus:bg-white focus:outline-none transition resize-none" />
                               </div>
                               <div>
                                  <label className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">Line Meaning (Back)</label>
                                  <textarea value={card.exampleTranslation} onChange={e => updateCard(card.id, 'exampleTranslation', e.target.value)} rows={2} className="w-full block text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded p-2 focus:border-indigo-500 focus:bg-white focus:outline-none transition resize-none" />
                               </div>
                            </div>
                         )}
                      </div>
                   ))}
                </div>
             )}
          </div>
        </div>
      </div>
    );
  };

  const renderPreview = () => {
    // Math to determine print layout
    const CARDS_PER_PAGE = 20;
    const TOTAL_PAGES = Math.ceil(cards.length / CARDS_PER_PAGE);
    
    // We want pairs of front and back pages
    const printablePages = [];
    
    for (let p = 0; p < TOTAL_PAGES; p++) {
       const pageSlice = cards.slice(p * CARDS_PER_PAGE, (p + 1) * CARDS_PER_PAGE);
       // pad out to exactly 20 cards if incomplete
       const paddedPage = [...pageSlice];
       while (paddedPage.length < CARDS_PER_PAGE) {
          paddedPage.push({
            id: `empty-${Math.random()}`,
            word: '', pos: '', pronunciation: '', definition: '', example: '', exampleTranslation: ''
          });
       }

       // Front side page
       printablePages.push({ side: 'FRONT', cards: paddedPage, pageNum: p * 2 + 1 });
       
       // Back side page
       // Remapping logic:
       // For a 4x5 grid, to print double sided correctly so card (row, col) back 
       // prints on the exact same physical spot, it must be placed at (row, 3 - col)
       const backPageCards = new Array(CARDS_PER_PAGE).fill(null);
       for(let i = 0; i < CARDS_PER_PAGE; i++){
          const row = Math.floor(i / 4);
          const col = i % 4;
          const targetIndex = row * 4 + (3 - col);
          backPageCards[i] = paddedPage[targetIndex];
       }
       printablePages.push({ side: 'BACK', cards: backPageCards, pageNum: p * 2 + 2 });
    }

    return (
       <div className="bg-gray-100 min-h-screen pb-20">
          <div className="no-print sticky top-0 z-50 bg-white border-b border-gray-200 shadow-sm px-6 py-4 flex justify-between items-center">
             <div className="flex items-center space-x-4">
                <button 
                  onClick={() => setMode('EDITOR')}
                  className="text-gray-600 hover:text-gray-900 font-medium px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition"
                >
                  &larr; Back to Editor
                </button>
             </div>
             <div className="flex items-center space-x-3">
                <button 
                  onClick={() => window.print()}
                  className="bg-white border border-gray-300 text-gray-800 px-6 py-2 rounded-lg font-medium tracking-wide flex items-center hover:bg-gray-50 shadow-sm transition"
                >
                  <Printer className="w-5 h-5 mr-2" />
                  Print
                </button>
                <button 
                  onClick={() => window.print()}
                  className="bg-indigo-600 text-white px-6 py-2 rounded-lg font-medium tracking-wide flex items-center hover:bg-indigo-700 shadow-md transition"
                >
                  <FileDown className="w-5 h-5 mr-2" />
                  Export PDF
                </button>
             </div>
          </div>
          
          <div className="no-print flex flex-col items-center mt-8 space-y-3 mb-8 px-4">
             <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 max-w-2xl text-sm text-amber-900 shadow-sm">
                <div className="flex items-start mb-2">
                   <Printer className="w-5 h-5 mr-2 text-amber-600 flex-shrink-0" />
                   <p><strong>For Printing:</strong> Before printing, select <strong className="text-black">Landscape Orientation</strong>, <strong className="text-black">A4 Paper Size</strong>, and <strong className="text-black">Double-Sided (Flip on Short Edge)</strong>. Ensure <strong className="text-black">Headers and footers</strong> are unchecked.</p>
                </div>
                <div className="flex items-start">
                   <FileDown className="w-5 h-5 mr-2 text-amber-600 flex-shrink-0" />
                   <p><strong>For PDF Export:</strong> Click "Export PDF" and then choose <strong className="text-black">"Save as PDF"</strong> as your destination in the print dialog. Ensure <strong className="text-black">Headers and footers</strong> are unchecked.</p>
                </div>
             </div>
             <p className="text-gray-400 text-xs">Note: CSS is set to remove margins, which hides default URLs and timestamps. If you still see them, uncheck "Headers and footers" in your print dialog.</p>
          </div>

          <div className="print-content flex flex-col items-center space-y-12 mt-6">
             {printablePages.map((page, index) => (
                <div key={index} className="a4-page shadow-2xl bg-white relative">
                   <div className={`absolute top-0 right-0 p-2 text-xs font-mono no-print ${page.side === 'FRONT' ? 'text-blue-500' : 'text-orange-500'}`}>
                      Page {page.pageNum} - {page.side}
                   </div>
                   
                   <div className="card-grid">
                      {page.cards.map((card, i) => (
                         <div key={card.id + i} className={`flashcard border-dashed ${!card.word ? 'opacity-20' : ''}`}>
                            {page.side === 'FRONT' ? (
                               <div className="card-inner front">
                                  <div className="fc-word">{card.word}</div>
                                  {card.cardType === 'verb' ? (
                                     <div className="fc-definition mt-2">{card.definition}</div>
                                  ) : (
                                     <>
                                        {card.pronunciation && <div className="fc-pronunciation">{card.pronunciation}</div>}
                                        {card.example && (
                                           <div 
                                              className="fc-example"
                                              dangerouslySetInnerHTML={{ __html: card.example.replace(/<b>/g, '<strong class="text-black font-bold">').replace(/<\/b>/g, '</strong>') }}
                                           />
                                        )}
                                     </>
                                  )}
                               </div>
                            ) : (
                               <div className="card-inner back">
                                  {card.cardType === 'verb' ? (
                                     <div className="flex flex-col space-y-4 w-full text-center">
                                        {card.pastTense && (
                                           <div>
                                              <div className="text-[9px] uppercase font-bold text-gray-400 tracking-wider mb-1">Past Tense</div>
                                              <div className="font-semibold text-[1.1rem] text-gray-900">{card.pastTense}</div>
                                           </div>
                                        )}
                                        {card.pastParticiple && (
                                           <div>
                                              <div className="text-[9px] uppercase font-bold text-gray-400 tracking-wider mb-1">Past Participle</div>
                                              <div className="font-semibold text-[1.1rem] text-gray-900">{card.pastParticiple}</div>
                                           </div>
                                        )}
                                     </div>
                                  ) : (
                                     <>
                                        <div className="fc-definition"><span className="fc-pos">{card.pos}</span> {card.definition}</div>
                                        {card.exampleTranslation && (
                                           <div className="fc-translation">
                                              <div className="fc-example-label">e.g.</div>
                                              {card.exampleTranslation}
                                           </div>
                                        )}
                                     </>
                                  )}
                               </div>
                            )}
                         </div>
                      ))}
                   </div>
                </div>
             ))}
          </div>
       </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans">
       {mode === 'EDITOR' ? renderEditor() : renderPreview()}
    </div>
  );
}
