"""Compile the original local Office components into offline templates."""
from pathlib import Path
import subprocess,json,io
from pptx import Presentation
from pptx.util import Inches,Pt
from pptx.dml.color import RGBColor

def assets(root,put):
 php="""<?php
require 'dothome/lib/office.php';
require 'dothome/lib/t3paper.php';
$out=[];
foreach([[2,2],[3,3],[4,3],[2,20]] as [$r,$c]){
 $seq=1300000000;$t=[];
 for($i=0;$i<$r;$i++)for($j=0;$j<$c;$j++)$t[$i][]='CELL'.$i.'_'.$j.'Z';
 $out[$r.'x'.$c]=t3OfficeTable($t,$seq);
}
echo json_encode($out);
"""
 tables=subprocess.check_output(['php'],input=php.encode(),cwd=root)
 json.loads(tables)
 put('assets/office/blocks.json',tables)
 deck=Presentation();deck.slide_width=Inches(13.33);deck.slide_height=Inches(7.5)
 for i in range(3):
  slide=deck.slides.add_slide(deck.slide_layouts[6])
  for x,y,text,size,color in [(0.8,0.6,f'FuelOffice    /    업무 검토     0{i+1}',16,'00796B'),(0.8,1.1,'TITLE'+str(i),28,'103149')]+[(0.8,2.15+0.68*j,'ITEM'+str(i)+'_'+str(j),16,'21465D') for j in range(7)]:
   shape=slide.shapes.add_textbox(Inches(x),Inches(y),Inches(11.9),Inches(.67))
   p=shape.text_frame.paragraphs[0];p.text=text
   p.font.name='Malgun Gothic';p.font.size=Pt(size);p.font.bold=size>20;p.font.color.rgb=RGBColor.from_string(color)
 b=io.BytesIO();deck.save(b);put('assets/office/brief.pptx',b.getvalue())
