import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { Bot } from "lucide-react";

import Layout from "../components/Layout";
import { useTRPC } from "../database/trpc";

import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type GPTResponse = {
    reply: string;
    action: "selectDepartment" | "awaitDirectionsConfirmation" | "goToDepartmentDirections" | null;
    params?: { name?: string };
};

const DepartmentSchema = z.object({
    id: z.number(),
    name: z.string(),
    description: z.string().nullable(),
    phoneNumber: z.string(),
    DepartmentServices: z.array(
        z.object({ service: z.object({ id: z.number(), name: z.string() }) })
    ),
    Location: z.array(
        z.object({
            id: z.number(),
            floor: z.number(),
            suite: z.string().nullable(),
            buildingId: z.number(),
            building: z.object({
                id: z.number(),
                name: z.string(),
                address: z.string(),
                phoneNumber: z.string(),
            }),
        })
    ),
});
type Department = z.infer<typeof DepartmentSchema>;

const DirectoryPage: React.FC = () => {
    const trpc = useTRPC();
    const navigate = useNavigate();

    const [chatOpen, setChatOpen] = useState(false);
    const [chatInput, setChatInput] = useState("");
    const [chatHistory, setChatHistory] = useState<{ role: "user" | "assistant"; message: string }[]>([]);
    const [selectedDepartment, setSelectedDepartment] = useState<Department | null>(null);
    const [pendingLocationRequest, setPendingLocationRequest] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const chatBoxRef = useRef<HTMLDivElement>(null);

    const { data: departmentsData } = useQuery(trpc.directories.getAllDepartments.queryOptions());
    const departmentsResult = departmentsData
        ? z.array(DepartmentSchema).safeParse(departmentsData)
        : undefined;
    const departments = departmentsResult?.success ? departmentsResult.data : [];

    const askMutation = useMutation(trpc.chat.ask.mutationOptions());

    const goToDirections = () => {
        const location = selectedDepartment?.Location[0];
        if (!location) return;
        navigate("/floorplan", {
            state: {
                building: location.building.name,
                destination: location.suite ?? "",
            },
        });
    };

    const handleChatInput = async (text: string) => {
        if (!text) return;
        setChatHistory((prev) => [...prev, { role: "user", message: text }]);

        try {
            const result = await askMutation.mutateAsync({ message: text });
            const parsed: GPTResponse = JSON.parse(result.raw);
            setChatHistory((prev) => [...prev, { role: "assistant", message: parsed.reply }]);

            if (parsed.action === "selectDepartment" && parsed.params?.name) {
                const match = departments.find(
                    (d) => d.name.trim().toLowerCase() === parsed.params!.name!.trim().toLowerCase()
                );
                if (match) setSelectedDepartment(match);
            }

            if (parsed.action === "awaitDirectionsConfirmation") {
                setPendingLocationRequest(true);
            }

            if (parsed.action === "goToDepartmentDirections") {
                goToDirections();
                setPendingLocationRequest(false);
            }
        } catch (err) {
            console.error("GPT error:", err);
            setChatHistory((prev) => [
                ...prev,
                { role: "assistant", message: "Sorry, I couldn't understand that." },
            ]);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        handleChatInput(chatInput.trim());
        setChatInput("");
    };

    useEffect(() => {
        if (pendingLocationRequest && chatInput.toLowerCase().includes("yes")) {
            goToDirections();
            setPendingLocationRequest(false);
            setChatInput("");
        }
    }, [chatInput]);

    useEffect(() => {
        chatBoxRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [chatHistory]);

    const startVoiceRecognition = () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

        if (!SpeechRecognition) {
            alert("Speech recognition not supported in this browser.");
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = "en-US";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = (event: any) => {
            const spokenText = event.results[0][0].transcript;
            setChatInput(spokenText);
            handleChatInput(spokenText);
        };

        recognition.onerror = (event: any) => {
            console.error("Speech recognition error: ", event.error);
        };

        recognition.start();
    };

    const filteredDepartments = departments.filter((dept) =>
        dept.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        dept.description?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <Layout>
            <div className="min-h-screen bg-white pt-20">
                <div className="fixed bottom-6 right-6 z-50">
                    <Button onClick={() => setChatOpen(!chatOpen)} className="rounded-full p-4 bg-blue-600">
                        <Bot className="h-6 w-6 text-white" />
                    </Button>
                </div>

                {chatOpen && (
                    <div className="fixed bottom-24 right-6 w-80 h-[500px] bg-white shadow-lg border rounded-lg flex flex-col overflow-hidden z-50">
                        <div className="flex-1 overflow-y-auto p-3 space-y-2">
                            {chatHistory.map((msg, idx) => (
                                <div
                                    key={idx}
                                    className={`p-2 rounded-lg text-sm max-w-[80%] whitespace-pre-wrap ${
                                        msg.role === "user"
                                            ? "ml-auto bg-blue-100 text-right"
                                            : "mr-auto bg-gray-100 text-left"
                                    }`}
                                >
                                    {msg.message}
                                </div>
                            ))}
                            <div ref={chatBoxRef} />
                        </div>

                        <form onSubmit={handleSubmit} className="p-3 border-t flex gap-2">
                            <Input
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                placeholder="Ask about a department..."
                                className="flex-1"
                            />
                            <Button type="submit" className="bg-blue-600 text-white">Ask</Button>
                            <Button type="button" onClick={startVoiceRecognition} className="bg-gray-200">🎤</Button>
                        </form>
                    </div>
                )}

                <main className="max-w-6xl mx-auto px-6 py-12">
                    <div className="mb-6">
                        <form onSubmit={(e) => e.preventDefault()}>
                            <Input
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Search departments or services..."
                            />
                        </form>
                    </div>

                    <div className="grid md:grid-cols-4 gap-8">
                        <div className="col-span-1">
                            <Accordion type="single" collapsible>
                                {filteredDepartments.map((dept) => (
                                    <AccordionItem value={dept.name} key={dept.id}>
                                        <AccordionTrigger>{dept.name}</AccordionTrigger>
                                        <AccordionContent>
                                            <Button
                                                variant="ghost"
                                                onClick={() => setSelectedDepartment(dept)}
                                                className={`text-left w-full ${selectedDepartment?.id === dept.id ? "text-blue-600 font-semibold" : ""}`}
                                            >
                                                View Info
                                            </Button>
                                        </AccordionContent>
                                    </AccordionItem>
                                ))}
                            </Accordion>
                        </div>

                        <div className="col-span-3 space-y-6">
                            {selectedDepartment && (
                                <Card>
                                    <CardHeader>
                                        <h2 className="text-2xl font-semibold">{selectedDepartment.name}</h2>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <p className="text-gray-700">{selectedDepartment.description}</p>
                                        <p className="text-gray-700">
                                            <strong>Phone:</strong> {selectedDepartment.phoneNumber}
                                        </p>
                                        {selectedDepartment.Location[0] && (
                                            <div>
                                                <p className="text-gray-700">
                                                    <strong>Location:</strong>{" "}
                                                    {selectedDepartment.Location[0].building.name}, Floor{" "}
                                                    {selectedDepartment.Location[0].floor}
                                                    {selectedDepartment.Location[0].suite && `, Suite ${selectedDepartment.Location[0].suite}`}
                                                </p>
                                                <Button onClick={goToDirections} className="mt-2 bg-blue-600 text-white">
                                                    Get Directions
                                                </Button>
                                            </div>
                                        )}
                                        {selectedDepartment.DepartmentServices.length > 0 && (
                                            <div className="pt-4">
                                                <h3 className="font-medium">Services</h3>
                                                <div className="flex flex-wrap gap-2 pt-1">
                                                    {selectedDepartment.DepartmentServices.map((s) => (
                                                        <Badge key={s.service.id}>{s.service.name}</Badge>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>
                            )}
                        </div>
                    </div>
                </main>
            </div>
        </Layout>
    );
};

export default DirectoryPage;
